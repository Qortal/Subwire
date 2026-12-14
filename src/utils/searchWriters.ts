/**
 * Writer search: Qortal names from Core's name search, ranked together with
 * the SubWire authors and profiles found in the publication index.
 */
import {
  AuthorStats,
  SearchIndexSnapshot,
  expectArray,
  isAbortError,
  searchCoreResources,
  throwIfAborted,
} from './searchIndex';
import { fold, wordStartIndex } from './searchText';
import type { WriterLikes } from './writerLikes';

export interface WriterHit {
  name: string;
  isAuthor: boolean;
  hasProfile: boolean;
  stats?: AuthorStats;
  score: number;
  isYou: boolean;
}

export interface NameSearchResult {
  names: string[];
  /** True when the contains page came back short: no more names to load. */
  exhausted: boolean;
}

const hubRequest = (params: Record<string, unknown>): Promise<unknown> =>
  (
    qortalRequest as unknown as (p: Record<string, unknown>) => Promise<unknown>
  )(params);

/** Same parsing as Torq: entries are either strings or `{ name }`. */
function parseNameResults(data: unknown): string[] {
  if (!Array.isArray(data)) return [];
  const names: string[] = [];
  for (const item of data) {
    const name =
      typeof item === 'string'
        ? item
        : item && typeof item === 'object'
          ? (item as { name?: unknown }).name
          : undefined;
    if (typeof name !== 'string') continue;
    const trimmed = name.trim();
    // U+2800 (Braille blank) is used for invisible names.
    if (!trimmed || trimmed.includes('⠀')) continue;
    names.push(name);
  }
  return names;
}

async function fetchNames(
  query: string,
  prefix: boolean,
  limit: number,
  offset: number,
  signal: AbortSignal
): Promise<string[]> {
  const sp = new URLSearchParams({
    query,
    limit: String(limit),
  });
  if (prefix) sp.set('prefix', 'true');
  if (offset) sp.set('offset', String(offset));
  try {
    const res = await fetch(`/names/search?${sp.toString()}`, { signal });
    if (!res.ok) throw new Error(`Name search failed (${res.status})`);
    return parseNameResults(await res.json());
  } catch (e) {
    if (isAbortError(e) || signal.aborted) throw e;
    const data = await hubRequest({
      action: 'SEARCH_NAMES',
      query,
      prefix,
      limit,
      offset,
    });
    throwIfAborted(signal);
    return parseNameResults(expectArray(data, 'Name search'));
  }
}

const NAME_CACHE_SIZE = 60;
const NAME_CACHE_TTL = 5 * 60 * 1000;
const nameCache = new Map<
  string,
  { at: number; promise: Promise<NameSearchResult> }
>();

/**
 * Prefix and contains name searches in parallel (Core sorts names
 * alphabetically, so a contains search alone may never reach the best
 * match). Cached per folded query; identical requests in flight are shared.
 */
export async function searchNames(
  q: string,
  signal: AbortSignal,
  { limit = 10, offset = 0 }: { limit?: number; offset?: number } = {},
  retried = false
): Promise<NameSearchResult> {
  const query = q.trim();
  const key = `${fold(query)}|${limit}|${offset}`;
  const now = Date.now();
  let entry = nameCache.get(key);
  if (entry && now - entry.at > NAME_CACHE_TTL) {
    nameCache.delete(key);
    entry = undefined;
  }
  if (!entry) {
    const promise = (async () => {
      const [byPrefix, byContains] = await Promise.all([
        offset === 0
          ? fetchNames(query, true, limit, 0, signal)
          : Promise.resolve([]),
        fetchNames(query, false, limit * 2, offset, signal),
      ]);
      const seen = new Set<string>();
      const names: string[] = [];
      for (const n of [...byPrefix, ...byContains]) {
        const f = n.toLowerCase();
        if (seen.has(f)) continue;
        seen.add(f);
        names.push(n);
      }
      return { names, exhausted: byContains.length < limit * 2 };
    })();
    entry = { at: now, promise };
    promise.catch(() => {
      if (nameCache.get(key)?.promise === promise) nameCache.delete(key);
    });
    nameCache.set(key, entry);
    while (nameCache.size > NAME_CACHE_SIZE) {
      const oldest = nameCache.keys().next().value;
      if (oldest === undefined) break;
      nameCache.delete(oldest);
    }
  } else {
    // Refresh the LRU position.
    nameCache.delete(key);
    nameCache.set(key, entry);
  }
  try {
    return await entry.promise;
  } catch (e) {
    // A shared request aborted by another caller: try once more with ours.
    if (isAbortError(e) && !signal.aborted && !retried) {
      return searchNames(q, signal, { limit, offset }, true);
    }
    throw e;
  }
}

const AVATAR_TTL = 10 * 60 * 1000;
const AVATAR_BATCH = 20;
const avatarCache = new Map<string, { at: number; has: boolean }>();
/** Checks in flight, by lowercased name, so concurrent callers share them. */
const avatarInflight = new Map<string, Promise<void>>();

/** Avatar thumbnail URL for a Qortal name (the app-wide helper). */
export { avatarUrl } from './avatarUrl';

/**
 * Looks up one batch and caches the answer for each name. Never rejects:
 * names whose check fails just show their letter this time. It runs without
 * a caller's signal because other callers may be waiting on it.
 */
async function checkAvatarBatch(batch: string[]): Promise<void> {
  try {
    const rows = await searchCoreResources({
      service: 'THUMBNAIL',
      identifier: 'qortal_avatar',
      exactMatchNames: true,
      mode: 'ALL',
      limit: 50,
      names: batch,
    });
    const found = new Set(
      rows
        .filter((r) => r.identifier === 'qortal_avatar' && r.size !== 32)
        .map((r) => r.name.toLowerCase())
    );
    const at = Date.now();
    for (const n of batch) {
      avatarCache.set(n.toLowerCase(), {
        at,
        has: found.has(n.toLowerCase()),
      });
    }
  } catch {
    // Unknown names just show their letter this time.
  }
}

/** Resolves with the promise, or rejects with an AbortError on abort. */
function untilAborted<T>(promise: Promise<T>, signal?: AbortSignal) {
  if (!signal) return promise;
  throwIfAborted(signal);
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => {
      signal.removeEventListener('abort', onAbort);
    });
  });
}

/**
 * Which of these names have a published avatar. Only names with one get an
 * <Avatar src>, so missing avatars show the letter instead of a 404 flicker.
 * A name already being checked for another caller isn't requested again.
 */
export async function fetchAvatarNames(
  names: string[],
  signal?: AbortSignal
): Promise<Set<string>> {
  const now = Date.now();
  const unknown: string[] = [];
  const waits = new Set<Promise<void>>();
  const seen = new Set<string>();
  for (const n of names) {
    const key = n.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const c = avatarCache.get(key);
    if (c && now - c.at <= AVATAR_TTL) continue;
    const pending = avatarInflight.get(key);
    if (pending) waits.add(pending);
    else unknown.push(n);
  }
  for (let i = 0; i < unknown.length; i += AVATAR_BATCH) {
    const batch = unknown.slice(i, i + AVATAR_BATCH);
    const promise = checkAvatarBatch(batch).finally(() => {
      for (const n of batch) {
        const key = n.toLowerCase();
        if (avatarInflight.get(key) === promise) avatarInflight.delete(key);
      }
    });
    for (const n of batch) avatarInflight.set(n.toLowerCase(), promise);
    waits.add(promise);
  }
  await untilAborted(Promise.all(waits), signal);
  const result = new Set<string>();
  for (const n of names) {
    if (avatarCache.get(n.toLowerCase())?.has) result.add(n);
  }
  return result;
}

// An exact name match ranks highest within a tier, but a SubWire author
// (+50) still comes before a Qortal name that merely equals the text, so
// "simon" puts Simon James (an author) above the bare name Simon.
function matchScore(f: string, fq: string): number {
  if (f === fq) return 60;
  if (f.startsWith(fq)) return 40;
  if (wordStartIndex(f, fq) !== -1) return 30;
  if (fq.length > 1 && f.includes(fq)) return 15;
  return 0;
}

function matches(f: string, fq: string): boolean {
  return fq.length === 1 ? f.startsWith(fq) : f.includes(fq);
}

/**
 * Ranks writers: SubWire authors first, then names with a SubWire profile,
 * then other Qortal names, each by how well the name matches.
 */
export function rankWriters(
  snap: SearchIndexSnapshot | null,
  q: string,
  networkNames: string[],
  authName?: string | null
): WriterHit[] {
  const raw = q.trim().replace(/^@/, '').trim();
  const fq = fold(raw);
  if (!fq) return [];
  const candidates = new Map<string, string>();
  if (snap) {
    for (const [f, stats] of snap.authors) {
      if (matches(f, fq)) candidates.set(f, stats.name);
    }
    for (const [f, name] of snap.profileNames) {
      if (!candidates.has(f) && matches(f, fq)) candidates.set(f, name);
    }
  }
  for (const n of networkNames) {
    const f = fold(n);
    if (!candidates.has(f)) candidates.set(f, n);
  }
  const you = authName ? fold(authName) : '';
  const hits: WriterHit[] = [];
  for (const [f, name] of candidates) {
    const stats = snap?.authors.get(f);
    const hasProfile = !!snap?.profileNames.has(f);
    const posts = stats ? stats.essays + stats.episodes + stats.groupPosts : 0;
    // Names returned by Core but not containing the text (Core also matches
    // look-alike characters) still count, just below every real match.
    let score = matchScore(f, fq) || 5;
    score += stats ? 50 : hasProfile ? 25 : 0;
    score += Math.min(10, 3 * Math.log2(1 + posts));
    hits.push({
      name,
      isAuthor: !!stats,
      hasProfile,
      stats,
      score,
      isYou: !!you && f === you,
    });
  }
  hits.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return hits;
}

const posts = (a: AuthorStats) => a.essays + a.episodes + a.groupPosts;

/** The most active SubWire authors: by post count, then by latest post. */
export function topAuthors(
  snap: SearchIndexSnapshot | null,
  count: number
): AuthorStats[] {
  if (!snap) return [];
  return [...snap.authors.values()]
    .sort((a, b) => posts(b) - posts(a) || b.latest - a.latest)
    .slice(0, count);
}

/** A writer in the most-liked order, with the key their likes are under. */
export interface RankedAuthor {
  /** The folded name: the key of the index's writers and of their likes. */
  key: string;
  author: AuthorStats;
}

/**
 * Every SubWire author, the most liked first: by the likes their publications
 * got from other readers (see likesByWriter), then by post count and latest
 * post. Without likes (their search failed), the most active first.
 */
export function rankedAuthors(
  snap: SearchIndexSnapshot | null,
  likes: Map<string, WriterLikes> | null
): RankedAuthor[] {
  if (!snap) return [];
  const liked = (key: string) => likes?.get(key)?.likes ?? 0;
  return [...snap.authors]
    .sort(
      ([keyA, a], [keyB, b]) =>
        liked(keyB) - liked(keyA) || posts(b) - posts(a) || b.latest - a.latest
    )
    .map(([key, author]) => ({ key, author }));
}

/** The first `count` of rankedAuthors. */
export function popularAuthors(
  snap: SearchIndexSnapshot | null,
  likes: Map<string, WriterLikes> | null,
  count: number
): AuthorStats[] {
  return rankedAuthors(snap, likes)
    .slice(0, count)
    .map(({ author }) => author);
}

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** "12 essays · 3 episodes · 2 for subscribers", or a fallback label. */
export function writerSummary(hit: WriterHit): string {
  if (hit.stats) {
    const parts: string[] = [];
    if (hit.stats.essays)
      parts.push(plural(hit.stats.essays, 'essay', 'essays'));
    if (hit.stats.episodes) {
      parts.push(plural(hit.stats.episodes, 'episode', 'episodes'));
    }
    if (hit.stats.groupPosts)
      parts.push(`${hit.stats.groupPosts} for subscribers`);
    return parts.join(' · ');
  }
  if (hit.hasProfile) return 'SubWire profile';
  return 'Qortal name';
}
