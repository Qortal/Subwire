/**
 * Client-side search index of SubWire publications.
 *
 * Facts measured on Core 6.1.9 that this relies on:
 * - `query=` also matches the hashed identifier ("wi", "ad" or "v1" return
 *   every row), so user text is never sent as `query`. Only `title=`,
 *   `description=` and `name=` are used, which are clean contains matches.
 * - Core's default mode LATEST returns one row per name, so `mode=ALL` is
 *   always sent.
 * - The whole corpus (about 500 DOCUMENT rows, 190 KB) comes back in one
 *   request in about 50 ms, so it is fetched once, kept in memory and in
 *   IndexedDB, and matched locally (sub-millisecond per query).
 * - Deleted resources are republished with 32 bytes; some still carry a
 *   title, so `size === 32` rows are dropped, as qapp-core does.
 */
import localforage from 'localforage';
import { formatDistanceToNow } from 'date-fns';
import {
  ENTITY_ARTICLE,
  ENTITY_EPISODE,
  ENTITY_ROOT,
  GROUP_PRIVATE_ARTICLE,
  GROUP_PRIVATE_EPISODE,
} from './articleQdn';
import { fold, tokenize, wordStartIndex } from './searchText';

export type PubKind = 'essay' | 'episode';

export interface IndexedPublication {
  name: string;
  identifier: string;
  kind: PubKind;
  group: boolean;
  title: string;
  subtitle: string;
  created: number;
  updated?: number;
  size: number;
  fTitle: string;
  fSub: string;
  fName: string;
}

export interface AuthorStats {
  name: string;
  essays: number;
  episodes: number;
  groupPosts: number;
  latest: number;
}

export interface IndexPrefixes {
  app: string;
  essay: string;
  episode: string;
  groupEssay: string;
  groupEpisode: string;
  profileId: string;
}

export interface SearchIndexSnapshot {
  fetchedAt: number;
  partial: boolean;
  rows: IndexedPublication[];
  /** Keyed by folded name. */
  authors: Map<string, AuthorStats>;
  /** Names with a SubWire profile: folded name -> name as published. */
  profileNames: Map<string, string>;
  prefixes: IndexPrefixes;
}

export interface IdentifierOps {
  buildSearchPrefix: (
    entityType: string | null,
    parentId: string | null,
    preEntity?: string
  ) => Promise<string>;
  createSingleIdentifier: (partialIdentifier: string) => Promise<string>;
}

interface CoreResource {
  name: string;
  identifier: string;
  service?: string;
  size?: number;
  created?: number;
  updated?: number;
  metadata?: { title?: string; description?: string };
}

type CompactRow = Omit<IndexedPublication, 'fTitle' | 'fSub' | 'fName'>;

export const INDEX_PAGE_SIZE = 500;
export const INDEX_CAP = 3000;
const MEMORY_TTL = 3 * 60 * 1000;
const PERSIST_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const RETRY_AFTER = 15 * 1000;
const DELETED_SIZE = 32;

/** Shared IndexedDB store for search data (a new DB, separate from Subwire-App). */
export const searchStore = localforage.createInstance({
  name: 'Subwire-Search',
  storeName: 'cache',
});

// ---------------------------------------------------------------------------
// Core requests: a direct GET (abortable), falling back to qortalRequest.

type ParamValue = string | number | boolean | string[] | undefined;

const lowerCaseKeys: Record<string, string> = {
  includeMetadata: 'includemetadata',
  excludeBlocked: 'excludeblocked',
  exactMatchNames: 'exactmatchnames',
};

const hubRequest = (params: Record<string, unknown>): Promise<unknown> =>
  (
    qortalRequest as unknown as (p: Record<string, unknown>) => Promise<unknown>
  )(params);

/**
 * Hub and GO may resolve with `{ error }` instead of rejecting. Anything that
 * isn't an array is a failure, never "no results".
 */
export function expectArray(data: unknown, what: string): unknown[] {
  if (Array.isArray(data)) return data;
  const message =
    data && typeof data === 'object' && 'error' in data
      ? String((data as { error: unknown }).error)
      : '';
  throw new Error(message || `${what} failed`);
}

export function isAbortError(e: unknown): boolean {
  return (
    !!e &&
    typeof e === 'object' &&
    (e as { name?: string }).name === 'AbortError'
  );
}

function abortError(): Error {
  const e = new Error('Aborted');
  e.name = 'AbortError';
  return e;
}

/** Throws an AbortError if the signal has been aborted. */
export function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw abortError();
}

function toQueryString(params: Record<string, ParamValue>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') continue;
    if (Array.isArray(value)) {
      // `names: [...]` is sent as repeated `name=` parameters.
      for (const v of value) sp.append(key === 'names' ? 'name' : key, v);
    } else {
      sp.append(lowerCaseKeys[key] || key, String(value));
    }
  }
  return sp.toString();
}

/**
 * GET /arbitrary/resources/search. Falls back to SEARCH_QDN_RESOURCES when the
 * direct request fails; the fallback can't be aborted, so its result is
 * dropped if the signal was aborted meanwhile.
 */
export async function searchCoreResources(
  params: Record<string, ParamValue>,
  signal?: AbortSignal
): Promise<CoreResource[]> {
  try {
    const res = await fetch(
      `/arbitrary/resources/search?${toQueryString(params)}`,
      { signal }
    );
    if (!res.ok) throw new Error(`Search failed (${res.status})`);
    return expectArray(await res.json(), 'Search') as CoreResource[];
  } catch (e) {
    if (isAbortError(e) || signal?.aborted) throw abortError();
    const data = await hubRequest({
      action: 'SEARCH_QDN_RESOURCES',
      ...params,
    });
    throwIfAborted(signal);
    return expectArray(data, 'Search') as CoreResource[];
  }
}

// ---------------------------------------------------------------------------
// Prefixes (built from identifierOperations, so test mode keeps working).

let prefixesPromise: Promise<IndexPrefixes> | null = null;

export function buildIndexPrefixes(ops: IdentifierOps): Promise<IndexPrefixes> {
  if (!prefixesPromise) {
    prefixesPromise = (async () => {
      const [essay, episode, groupEssay, groupEpisode, profileId] =
        await Promise.all([
          ops.buildSearchPrefix(ENTITY_ARTICLE, ENTITY_ROOT),
          ops.buildSearchPrefix(ENTITY_EPISODE, ENTITY_ROOT),
          // null entity with a pre-entity gives `<app>-<label>-`, which
          // covers every group, not only the ones the user belongs to.
          ops.buildSearchPrefix(null, '', GROUP_PRIVATE_ARTICLE),
          ops.buildSearchPrefix(null, '', GROUP_PRIVATE_EPISODE),
          ops.createSingleIdentifier('profile'),
        ]);
      const app = essay.slice(0, essay.indexOf('-') + 1);
      return { app, essay, episode, groupEssay, groupEpisode, profileId };
    })().catch((e) => {
      prefixesPromise = null;
      throw e;
    });
  }
  return prefixesPromise;
}

/** Which kind of publication an identifier is, or null (media, likes...). */
export function classify(
  identifier: string,
  p: IndexPrefixes
): { kind: PubKind; group: boolean } | null {
  if (identifier.startsWith(p.essay)) return { kind: 'essay', group: false };
  if (identifier.startsWith(p.episode))
    return { kind: 'episode', group: false };
  if (identifier.startsWith(p.groupEssay))
    return { kind: 'essay', group: true };
  if (identifier.startsWith(p.groupEpisode))
    return { kind: 'episode', group: true };
  return null;
}

function toCompactRow(r: CoreResource, p: IndexPrefixes): CompactRow | null {
  if (!r?.identifier || !r.name) return null;
  if (r.size === DELETED_SIZE) return null;
  const type = classify(r.identifier, p);
  if (!type) return null;
  const title = r.metadata?.title?.trim();
  // Fully encrypted group posts (and some old rows) have no public title.
  if (!title) return null;
  return {
    name: r.name,
    identifier: r.identifier,
    kind: type.kind,
    group: type.group,
    title,
    subtitle: r.metadata?.description?.trim() || '',
    created: r.created || 0,
    updated: r.updated,
    size: r.size || 0,
  };
}

function expandRow(r: CompactRow): IndexedPublication {
  return {
    ...r,
    fTitle: fold(r.title),
    fSub: fold(r.subtitle),
    fName: fold(r.name),
  };
}

export function rowTime(r: { created: number; updated?: number }): number {
  return r.updated || r.created || 0;
}

function buildSnapshot(
  compact: CompactRow[],
  fetchedAt: number,
  partial: boolean,
  profileNames: Map<string, string>,
  prefixes: IndexPrefixes
): SearchIndexSnapshot {
  const rows = compact.map(expandRow);
  const authors = new Map<string, AuthorStats>();
  for (const r of rows) {
    let a = authors.get(r.fName);
    if (!a) {
      a = { name: r.name, essays: 0, episodes: 0, groupPosts: 0, latest: 0 };
      authors.set(r.fName, a);
    }
    if (r.group) a.groupPosts++;
    else if (r.kind === 'essay') a.essays++;
    else a.episodes++;
    a.latest = Math.max(a.latest, rowTime(r));
  }
  return { fetchedAt, partial, rows, authors, profileNames, prefixes };
}

async function fetchProfileNames(
  p: IndexPrefixes,
  signal?: AbortSignal
): Promise<Map<string, string>> {
  const rows = await searchCoreResources(
    {
      service: 'METADATA',
      identifier: p.profileId,
      mode: 'ALL',
      excludeBlocked: true,
      limit: 1000,
    },
    signal
  );
  const names = new Map<string, string>();
  for (const r of rows) {
    if (r.identifier !== p.profileId || r.size === DELETED_SIZE) continue;
    if (r.name) names.set(fold(r.name), r.name);
  }
  return names;
}

/** Fetches the corpus, 500 rows a page, up to INDEX_CAP rows. */
export async function fetchIndex(
  p: IndexPrefixes,
  signal?: AbortSignal
): Promise<SearchIndexSnapshot> {
  // The profile list is a nice-to-have: an error there doesn't fail the index.
  const profilesPromise = fetchProfileNames(p, signal).catch(
    () => new Map<string, string>()
  );
  const raw: CoreResource[] = [];
  let partial = false;
  for (let offset = 0; ; offset += INDEX_PAGE_SIZE) {
    const page = await searchCoreResources(
      {
        service: 'DOCUMENT',
        identifier: p.app,
        prefix: true,
        mode: 'ALL',
        includeMetadata: true,
        excludeBlocked: true,
        reverse: true,
        limit: INDEX_PAGE_SIZE,
        offset,
      },
      signal
    );
    raw.push(...page);
    if (page.length < INDEX_PAGE_SIZE) break;
    if (raw.length >= INDEX_CAP) {
      partial = true;
      break;
    }
  }
  const compact: CompactRow[] = [];
  for (const r of raw) {
    const row = toCompactRow(r, p);
    if (row) compact.push(row);
  }
  const profileNames = await profilesPromise;
  return buildSnapshot(compact, Date.now(), partial, profileNames, p);
}

// ---------------------------------------------------------------------------
// Module cache with a tiny subscribe API for useSyncExternalStore.

export type IndexStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface IndexState {
  snapshot: SearchIndexSnapshot | null;
  status: IndexStatus;
  error: Error | null;
  loading: boolean;
}

let indexState: IndexState = {
  snapshot: null,
  status: 'idle',
  error: null,
  loading: false,
};
let inflight: Promise<SearchIndexSnapshot | null> | null = null;
let lastFailureAt = 0;
let persistedChecked = false;
const listeners = new Set<() => void>();

function setIndexState(patch: Partial<IndexState>) {
  const next = { ...indexState, ...patch };
  next.status = next.snapshot
    ? 'ready'
    : next.loading
      ? 'loading'
      : next.error
        ? 'error'
        : 'idle';
  indexState = next;
  listeners.forEach((fn) => fn());
}

export function getIndexState(): IndexState {
  return indexState;
}

export function getSnapshot(): SearchIndexSnapshot | null {
  return indexState.snapshot;
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

const persistKey = (p: IndexPrefixes) => `index_v1:${p.app}`;

interface PersistedIndex {
  fetchedAt: number;
  partial: boolean;
  rows: CompactRow[];
}

async function loadPersisted(p: IndexPrefixes) {
  try {
    const saved = await searchStore.getItem<PersistedIndex>(persistKey(p));
    if (!saved || !Array.isArray(saved.rows)) return null;
    if (Date.now() - saved.fetchedAt > PERSIST_MAX_AGE) return null;
    return buildSnapshot(
      saved.rows,
      saved.fetchedAt,
      !!saved.partial,
      new Map(),
      p
    );
  } catch {
    return null;
  }
}

function persist(snap: SearchIndexSnapshot) {
  const rows: CompactRow[] = snap.rows.map((r) => ({
    name: r.name,
    identifier: r.identifier,
    kind: r.kind,
    group: r.group,
    title: r.title,
    subtitle: r.subtitle,
    created: r.created,
    updated: r.updated,
    size: r.size,
  }));
  const value: PersistedIndex = {
    fetchedAt: snap.fetchedAt,
    partial: snap.partial,
    rows,
  };
  searchStore.setItem(persistKey(snap.prefixes), value).catch(() => {
    // Storage may be full or unavailable; the memory copy still works.
  });
}

/**
 * Returns the index, fetching it when missing or older than 3 minutes.
 * Stale-while-revalidate: a cached snapshot stays available while a fresh one
 * is fetched in the background. One request is shared by all callers, and
 * after a failure another attempt is made only after 15 seconds (unless
 * forced). Never rejects.
 */
export function ensureIndex(
  ops: IdentifierOps,
  opts: { force?: boolean } = {}
): Promise<SearchIndexSnapshot | null> {
  const now = Date.now();
  const snap = indexState.snapshot;
  if (!opts.force && persistedChecked && snap) {
    if (now - snap.fetchedAt < MEMORY_TTL) return Promise.resolve(snap);
  }
  if (inflight) return inflight;
  if (!opts.force && lastFailureAt && now - lastFailureAt < RETRY_AFTER) {
    return Promise.resolve(snap);
  }
  inflight = (async () => {
    setIndexState({ loading: true });
    try {
      const prefixes = await buildIndexPrefixes(ops);
      if (!persistedChecked) {
        persistedChecked = true;
        if (!indexState.snapshot) {
          const saved = await loadPersisted(prefixes);
          if (saved && !indexState.snapshot) {
            setIndexState({ snapshot: saved });
          }
        }
      }
      const fresh = await fetchIndex(prefixes);
      lastFailureAt = 0;
      setIndexState({ snapshot: fresh, error: null, loading: false });
      if (fresh.rows.length) persist(fresh);
      return fresh;
    } catch (e) {
      lastFailureAt = Date.now();
      setIndexState({
        error: e instanceof Error ? e : new Error(String(e)),
        loading: false,
      });
      return indexState.snapshot;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** "by name · Essay · 2 days ago · subtitle" (subtitle first for episodes). */
export function pubDetails(row: IndexedPublication): string {
  const type = row.kind === 'episode' ? 'Episode' : 'Essay';
  const time = rowTime(row);
  const when = time > 0 ? formatDistanceToNow(time, { addSuffix: true }) : '';
  const by = `by ${row.name}`;
  // Episode titles often repeat the show name, so the subtitle leads there.
  const parts =
    row.kind === 'episode'
      ? [row.subtitle, by, type, when]
      : [by, type, when, row.subtitle];
  return parts.filter(Boolean).join(' · ');
}

// ---------------------------------------------------------------------------
// Matching and ranking.

export interface PublicationHit {
  row: IndexedPublication;
  score: number;
}

export interface SearchPublicationsOptions {
  kinds?: PubKind[];
  groupOnly?: boolean;
  sort?: 'relevance' | 'newest';
  limit?: number;
}

function fieldScore(
  hay: string,
  tok: string,
  wordStart: number,
  contains: number
): number {
  const i = wordStartIndex(hay, tok);
  if (i !== -1) return wordStart;
  // A one-character token only counts at the start of a word.
  if (tok.length > 1 && hay.includes(tok)) return contains;
  return 0;
}

/** Score of one row for the folded tokens; 0 means "no match". */
export function scorePublication(
  row: IndexedPublication,
  tokens: string[],
  phrase: string
): number {
  let total = 0;
  for (const tok of tokens) {
    let best = 0;
    const t = wordStartIndex(row.fTitle, tok);
    if (t !== -1) best = 30 + (t === 0 ? 10 : 0);
    else if (tok.length > 1 && row.fTitle.includes(tok)) best = 15;
    best = Math.max(best, fieldScore(row.fName, tok, 20, 10));
    best = Math.max(best, fieldScore(row.fSub, tok, 8, 4));
    if (best === 0) return 0;
    total += best;
  }
  if (tokens.length > 1 && row.fTitle.includes(phrase)) total += 25;
  if (row.fTitle === phrase) total += 50;
  return total;
}

export function searchPublications(
  snap: Pick<SearchIndexSnapshot, 'rows'> | null,
  q: string,
  opts: SearchPublicationsOptions = {}
): PublicationHit[] {
  if (!snap) return [];
  const tokens = tokenize(q);
  if (tokens.length === 0) return [];
  const phrase = tokens.join(' ');
  const hits: PublicationHit[] = [];
  for (const row of snap.rows) {
    if (opts.kinds && !opts.kinds.includes(row.kind)) continue;
    if (opts.groupOnly && !row.group) continue;
    const score = scorePublication(row, tokens, phrase);
    if (score > 0) hits.push({ row, score });
  }
  if (opts.sort === 'newest') {
    hits.sort((a, b) => rowTime(b.row) - rowTime(a.row));
  } else {
    hits.sort((a, b) => b.score - a.score || rowTime(b.row) - rowTime(a.row));
  }
  return opts.limit ? hits.slice(0, opts.limit) : hits;
}

/**
 * Server-side contains searches, used only when the index is partial (it hit
 * INDEX_CAP). Runs `title=`, `description=` and `name=` for the longest token
 * and keeps only real publications (checked with startsWith via classify).
 */
export async function serverSearchPublications(
  p: IndexPrefixes,
  q: string,
  signal?: AbortSignal
): Promise<IndexedPublication[]> {
  const tok = tokenize(q)
    .filter((t) => t.length >= 2)
    .sort((a, b) => b.length - a.length)[0];
  if (!tok) return [];
  const base = {
    service: 'DOCUMENT',
    identifier: p.app,
    mode: 'ALL',
    includeMetadata: true,
    excludeBlocked: true,
    reverse: true,
    limit: 100,
  };
  const results = await Promise.all(
    (['title', 'description', 'name'] as const).map((field) =>
      searchCoreResources({ ...base, [field]: tok }, signal)
    )
  );
  const seen = new Set<string>();
  const rows: IndexedPublication[] = [];
  for (const r of results.flat()) {
    const row = toCompactRow(r, p);
    if (!row) continue;
    const key = `${row.name}/${row.identifier}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push(expandRow(row));
  }
  return rows;
}
