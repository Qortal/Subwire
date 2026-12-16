/**
 * Reading and writing shared comment threads (tqc1) on QDN: one search per
 * thread, bodies only when a description says the text goes on, and one
 * publish per comment (with the thread's subject record the first time).
 *
 * Writes are split in two (prepare, then send) so the page can show a
 * comment before Hub answers. Comments published here are kept as pending
 * rows until Core's search lists them, which can take a few minutes.
 */
import {
  buildBody,
  buildDescription,
  buildOwnerRecord,
  buildSubjectRecord,
  bodyTipField,
  commentIdentifier,
  COMMENTS_APP,
  DELETED_DATA64,
  deletedDescription,
  nameKey,
  newCommentId,
  ownerIdentifier,
  parseBody,
  parseCommentIdentifier,
  parseDescription,
  parseOwnerBody,
  readBodyTip,
  subjectFromRows,
  threadKey,
  tipAmountText,
  threadSearch,
  TQC1_PREFIX,
  TQC1_SERVICE,
  type BodyTip,
  type DescriptionTip,
  type OwnerSettings,
  type Tqc1Body,
  type Tqc1Node,
  type Tqc1Row,
} from './tqc1';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

const THREAD_TTL_MS = 30_000;
/** A search this recent counts as fresh: a page and its parts share it. */
const FRESH_MS = 5_000;
/** How long a comment published here shows before Core's search lists it. */
const PENDING_TTL_MS = 10 * 60_000;
const PENDING_KEY = 'subwire_tqc1_pending';
const BODY_CONCURRENCY = 4;
/** Body fields of the standard; anything else is an app's own and is kept. */
const BODY_KEYS = new Set(['tqc', 'text', 'parent', 'media', 'edited']);

export type PendingState = 'sending' | 'syncing';

interface PendingEntry {
  row: Tqc1Row;
  state: PendingState;
  expires: number;
  /**
   * Brought back by a reload before Hub answered: it may never have gone
   * out. It shows as before, but doesn't count as published.
   */
  unsure?: boolean;
}

/** A pending row seen published by Hub: not one still sending or unsure. */
const isPublished = (entry: PendingEntry) =>
  entry.state === 'syncing' && !entry.unsure;

const threadCache = new Map<
  string,
  { rows: Tqc1Row[]; at: number; expires: number }
>();
const threadInflight = new Map<string, Promise<Tqc1Row[]>>();
let pendingRows: Map<string, PendingEntry[]> | null = null;
/** A pending copy in a thread's rows: the row it covers (null: none listed). */
const laidOver = new WeakMap<Tqc1Row, Tqc1Row | null>();
const bodyCache = new Map<string, unknown>();
/** Body fetches still running, so two readers of one body share a request. */
const bodyInflight = new Map<string, Promise<unknown>>();
const listeners = new Set<(S: string) => void>();

/** Called with a thread key whenever that thread changes here. */
export function onThreadChange(listener: (S: string) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(S: string) {
  for (const listener of listeners) {
    try {
      listener(S);
    } catch {
      // A listener's failure is its own.
    }
  }
}

export function invalidateThread(S: string) {
  threadCache.delete(S);
  threadInflight.delete(S);
}

/**
 * After a change made here: a running search no longer counts and the next
 * fresh read searches again, but the rows already here stay usable, so the
 * page redraws at once with the pending rows laid over them.
 */
function staleThread(S: string) {
  threadInflight.delete(S);
  const hit = threadCache.get(S);
  if (hit) hit.at = 0;
}

const rowsSignature = (rows: Tqc1Row[]) =>
  rows
    .map(
      (r) =>
        `${r.name.toLowerCase()}|${r.identifier}|${r.updated ?? r.created ?? 0}|${r.size ?? ''}|${r.metadata?.description ?? ''}`
    )
    .sort()
    .join('\n');

const encoder = new TextEncoder();

export function utf8ToBase64(text: string): string {
  let binary = '';
  for (const byte of encoder.encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** Hub can answer a request with `{ error }` instead of failing it. */
const isHubError = (result: unknown): result is { error: unknown } =>
  !!result && typeof result === 'object' && 'error' in result;

/** Core's listed size of a file of n bytes. */
export const listedSize = (n: number) => Math.floor((n + 16) / 16) * 16 + 16;

// Pending rows live in localStorage too, so they survive Hub reloading the app.
function pendingStore(): Map<string, PendingEntry[]> {
  if (pendingRows) return pendingRows;
  pendingRows = new Map();
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    const saved = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const now = Date.now();
    for (const [S, list] of Object.entries(saved || {})) {
      if (!Array.isArray(list)) continue;
      const entries = list
        .filter(
          (
            e
          ): e is {
            row: Tqc1Row;
            expires: number;
            state?: unknown;
            unsure?: unknown;
            body?: unknown;
          } =>
            !!e &&
            typeof e.expires === 'number' &&
            e.expires > now &&
            typeof e.row?.name === 'string' &&
            typeof e.row?.identifier === 'string'
        )
        .map((e): PendingEntry => {
          // Its body as published here: Core may not serve it yet.
          if (parseBody(e.body)) bodyCache.set(versionKey(e.row), e.body);
          // Saved before Hub answered (or by an older version): unsure.
          const published = e.state === 'syncing' && e.unsure !== true;
          return {
            row: e.row,
            expires: e.expires,
            state: 'syncing',
            ...(published ? {} : { unsure: true }),
          };
        });
      if (entries.length) pendingRows.set(S, entries);
    }
  } catch {
    // Storage can be off or full: pending rows then last for this visit only.
  }
  return pendingRows;
}

function savePending() {
  try {
    const out: Record<
      string,
      {
        row: Tqc1Row;
        expires: number;
        state: PendingState;
        unsure?: boolean;
        body?: unknown;
      }[]
    > = {};
    for (const [S, list] of pendingStore()) {
      if (list.length) {
        out[S] = list.map(({ row, expires, state, unsure }) => {
          // The body too, so a reload shows the whole text (and your tip)
          // without asking Core for a body it may not have yet.
          const body = bodyCache.get(versionKey(row));
          return {
            row,
            expires,
            // Whether Hub had published it, for after a reload.
            state,
            ...(unsure ? { unsure } : {}),
            ...(body ? { body } : {}),
          };
        });
      }
    }
    if (Object.keys(out).length) {
      localStorage.setItem(PENDING_KEY, JSON.stringify(out));
    } else {
      localStorage.removeItem(PENDING_KEY);
    }
  } catch {
    // See pendingStore.
  }
}

const rowKey = (row: Tqc1Row) => `${row.name.toLowerCase()}|${row.identifier}`;

/** How far Hub's time on a publish may fall behind the time taken here. */
const CLOCK_SKEW_MS = 5_000;

/** Whether search lists the pending version of a row (or a newer one). */
function listsPending(row: Tqc1Row, pending: Tqc1Row) {
  // A change to a row already on QDN: the earlier version doesn't count.
  if (pending.updated != null) {
    return (
      row.updated != null && row.updated >= pending.updated - CLOCK_SKEW_MS
    );
  }
  // A new row: its identifier is new, so any listing of it is this one.
  return (row.updated ?? row.created ?? 0) >= (pending.created ?? 0) - 60_000;
}

/** Search rows with this app's pending rows laid over them. */
export function withPending(S: string, rows: Tqc1Row[]): Tqc1Row[] {
  const store = pendingStore();
  const now = Date.now();
  const before = store.get(S) || [];
  const pending = before.filter((p) => p.expires > now);
  if (!pending.length) {
    if (before.length) {
      store.delete(S);
      savePending();
    }
    return rows;
  }
  const listed = new Map(rows.map((row) => [rowKey(row), row]));
  const keep: PendingEntry[] = [];
  const merged = [...rows];
  for (const entry of pending) {
    const row = listed.get(rowKey(entry.row));
    // Search lists it with the change: the pending copy has done its job.
    if (row && listsPending(row, entry.row)) continue;
    keep.push(entry);
    if (row) {
      const copy = { ...row, ...entry.row };
      laidOver.set(copy, row);
      merged[merged.indexOf(row)] = copy;
    } else {
      laidOver.set(entry.row, null);
      merged.push(entry.row);
    }
  }
  if (keep.length !== before.length) {
    if (keep.length) store.set(S, keep);
    else store.delete(S);
    savePending();
  }
  return merged;
}

/** The comments of a thread still waiting for Hub or for search, by identifier. */
export function pendingStates(S: string): Map<string, PendingState> {
  const now = Date.now();
  return new Map(
    (pendingStore().get(S) || [])
      .filter((p) => p.expires > now)
      .map((p) => [p.row.identifier, p.state])
  );
}

/**
 * A thread's rows without the pending copies Hub hasn't been seen to
 * publish (still sending, or brought back unsure by a reload): such a copy
 * gives way to the row Core lists, if it lists one.
 */
export function sentRows(S: string, rows: Tqc1Row[]): Tqc1Row[] {
  const now = Date.now();
  const published = new Set(
    (pendingStore().get(S) || [])
      .filter((p) => p.expires > now && isPublished(p))
      .map((p) => rowKey(p.row))
  );
  return rows.flatMap((row) => {
    if (!laidOver.has(row) || published.has(rowKey(row))) return [row];
    const listed = laidOver.get(row);
    return listed ? [listed] : [];
  });
}

/**
 * Whether a thread has its subject record: a valid one (anyone's, its text
 * checked against S) that Core lists or Hub published here. One still with
 * Hub, or brought back unsure by a reload, doesn't count: when in doubt a
 * comment sends its own, and a second copy does no harm.
 */
export async function listsSubjectRecord(
  S: string,
  rows: Tqc1Row[]
): Promise<boolean> {
  return !!(await subjectFromRows(sentRows(S, rows), S));
}

/** The pending copy of one comment, if there is one. */
export function pendingEntry(
  S: string,
  identifier: string
): { row: Tqc1Row; state: PendingState; unsure: boolean } | null {
  const entry = (pendingStore().get(S) || []).find(
    (p) => p.row.identifier === identifier && p.expires > Date.now()
  );
  return entry
    ? { row: entry.row, state: entry.state, unsure: !!entry.unsure }
    : null;
}

/** unsure: put back as a reload left it, when a change to it failed. */
export function addPending(
  S: string,
  row: Tqc1Row,
  state: PendingState,
  unsure = false
) {
  const store = pendingStore();
  const list = (store.get(S) || []).filter(
    (p) => rowKey(p.row) !== rowKey(row)
  );
  list.push({
    row,
    state,
    expires: Date.now() + PENDING_TTL_MS,
    ...(unsure ? { unsure } : {}),
  });
  store.set(S, list);
  savePending();
  staleThread(S);
  notify(S);
}

export function markPending(
  S: string,
  identifier: string,
  state: PendingState
) {
  for (const entry of pendingStore().get(S) || []) {
    if (entry.row.identifier === identifier) {
      entry.state = state;
      // Hub's answer for it: no longer unsure.
      delete entry.unsure;
    }
  }
  savePending();
  staleThread(S);
  notify(S);
}

export function dropPending(S: string, identifier: string) {
  const store = pendingStore();
  const list = (store.get(S) || []).filter(
    (p) => p.row.identifier !== identifier
  );
  if (list.length) store.set(S, list);
  else store.delete(S);
  savePending();
  staleThread(S);
  notify(S);
}

/**
 * Every row of one thread: comments at any level and both records.
 * fresh: search again unless a search is running or has just run.
 */
export async function fetchThreadRows(
  S: string,
  { fresh = false }: { fresh?: boolean } = {}
): Promise<Tqc1Row[]> {
  const now = Date.now();
  const hit = threadCache.get(S);
  if (hit && hit.expires > now && (!fresh || now - hit.at < FRESH_MS)) {
    return withPending(S, hit.rows);
  }
  const inflight = threadInflight.get(S);
  if (inflight) return withPending(S, await inflight);
  const request = (async () => {
    const result = await qortalRequest(threadSearch(S));
    // An error answer is not an empty thread: never cache it.
    if (!Array.isArray(result)) {
      throw isHubError(result) ? result : new Error('No search results');
    }
    const prefix = `${TQC1_PREFIX}${S}-`;
    return result.filter(
      (row): row is Tqc1Row =>
        !!row &&
        typeof (row as Tqc1Row).name === 'string' &&
        typeof (row as Tqc1Row).identifier === 'string' &&
        (row as Tqc1Row).identifier.startsWith(prefix)
    );
  })();
  threadInflight.set(S, request);
  try {
    const rows = await request;
    // A search that started before a post, an edit or a newer search keeps
    // its rows to itself: the cache holds only the current one's.
    if (threadInflight.get(S) === request) {
      const before = threadCache.get(S);
      threadCache.set(S, {
        rows,
        at: Date.now(),
        expires: Date.now() + THREAD_TTL_MS,
      });
      // Others showing this thread (a count) follow a change found here.
      if (before && rowsSignature(before.rows) !== rowsSignature(rows)) {
        notify(S);
      }
    }
    return withPending(S, rows);
  } finally {
    if (threadInflight.get(S) === request) threadInflight.delete(S);
  }
}

/** A thread's rows when they are already here, without a search. */
export function peekThreadRows(S: string): Tqc1Row[] | undefined {
  const hit = threadCache.get(S);
  return hit && hit.expires > Date.now() ? withPending(S, hit.rows) : undefined;
}

/**
 * Store a thread's rows from a search known to hold all of them, such as
 * every comment made since the article was published (the cards' batch).
 */
export function primeThreadRows(S: string, rows: Tqc1Row[], expires: number) {
  if (threadInflight.has(S)) return;
  const prefix = `${TQC1_PREFIX}${S}-`;
  threadCache.set(S, {
    rows: rows.filter((row) => row.identifier.startsWith(prefix)),
    at: Date.now(),
    expires,
  });
}

/** A body as published: Hub may hand it over parsed, as text or as base64. */
function decodeRaw(raw: unknown): unknown {
  if (raw && typeof raw === 'object') return raw;
  if (typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw);
  } catch {
    // Not JSON text: try base64.
  }
  try {
    const binary = atob(raw.trim());
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

const versionKey = (row: {
  name: string;
  identifier: string;
  updated?: number | null;
  created?: number;
}) => `${row.name}|${row.identifier}|${row.updated ?? row.created ?? 0}`;

/** Remember a body published here, so it shows before other nodes have it. */
export function rememberBody(
  row: {
    name: string;
    identifier: string;
    updated?: number | null;
    created?: number;
  },
  body: string
) {
  try {
    bodyCache.set(versionKey(row), JSON.parse(body));
  } catch {
    // Only JSON bodies are published here.
  }
}

async function fetchRaw(name: string, identifier: string): Promise<unknown> {
  try {
    const raw = await qortalRequest({
      action: 'FETCH_QDN_RESOURCE',
      service: TQC1_SERVICE,
      name,
      identifier,
    });
    const value = decodeRaw(raw);
    // Not here yet, or Hub couldn't read it: try again next time.
    return isHubError(value) ? null : value;
  } catch {
    return null;
  }
}

async function cachedRaw(row: {
  name: string;
  identifier: string;
  updated?: number | null;
  created?: number;
}): Promise<unknown> {
  const key = versionKey(row);
  if (bodyCache.has(key)) return bodyCache.get(key);
  const running = bodyInflight.get(key);
  if (running) return running;
  const request = fetchRaw(row.name, row.identifier)
    .then((raw) => {
      if (raw) bodyCache.set(key, raw);
      return raw;
    })
    .finally(() => {
      if (bodyInflight.get(key) === request) bodyInflight.delete(key);
    });
  bodyInflight.set(key, request);
  return request;
}

/** A comment's body as published, from the cache when it is there. */
export async function readCommentBody(row: {
  name: string;
  identifier: string;
  updated?: number | null;
  created?: number;
}): Promise<Tqc1Body | null> {
  return parseBody(await cachedRaw(row));
}

/**
 * A comment's body, telling apart one that isn't a tqc1 body (null) from one
 * that couldn't be fetched, at least not yet (undefined).
 */
export async function readCommentBodyIfThere(row: {
  name: string;
  identifier: string;
  updated?: number | null;
  created?: number;
}): Promise<Tqc1Body | null | undefined> {
  const raw = await cachedRaw(row);
  return raw == null ? undefined : parseBody(raw);
}

/** The body's fields that aren't the standard's: an edit keeps them. */
export function bodyExtras(body: Tqc1Body): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(body).filter(([key]) => !BODY_KEYS.has(key))
  );
}

/** A comment's body; null when it can't be read (yet). */
export async function fetchCommentBody(
  name: string,
  identifier: string
): Promise<Tqc1Body | null> {
  return parseBody(await fetchRaw(name, identifier));
}

/** The publisher's record from its body, when its lists don't fit its description. */
export async function fetchOwnerBody(
  row: Tqc1Row
): Promise<OwnerSettings | null> {
  return parseOwnerBody(await cachedRaw(row));
}

/**
 * Bodies of the nodes whose description says the text goes on, a few at a
 * time. null: fetched, but not a tqc1 body (it never will be). Left out:
 * not here yet.
 */
export async function fetchMissingBodies(
  nodes: Tqc1Node[]
): Promise<Map<string, Tqc1Body | null>> {
  const wanted = nodes.filter((node) => node.needsBody && !node.deleted);
  const bodies = new Map<string, Tqc1Body | null>();
  let next = 0;
  const worker = async () => {
    while (next < wanted.length) {
      const node = wanted[next];
      next += 1;
      const raw = await cachedRaw(node);
      if (raw != null) {
        bodies.set(`${node.name}|${node.identifier}`, parseBody(raw));
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(BODY_CONCURRENCY, wanted.length) }, worker)
  );
  return bodies;
}

/** Whether a comment is drawn: it isn't deleted, or one of its replies is drawn. */
export function commentShows(node: Tqc1Node): boolean {
  return !node.deleted || node.replies.some(commentShows);
}

/** Every node of a thread, depth first. */
export function flattenNodes(comments: Tqc1Node[]): Tqc1Node[] {
  const out: Tqc1Node[] = [];
  const walk = (list: Tqc1Node[]) => {
    for (const node of list) {
      out.push(node);
      walk(node.replies);
    }
  };
  walk(comments);
  return out;
}

export type Resource = Record<string, unknown>;

/** A publish ready to send, and the rows to show until search lists them. */
export interface PreparedPublish {
  S: string;
  resources: Resource[];
  rows: Tqc1Row[];
}

export interface PreparedComment extends PreparedPublish {
  C: string;
  identifier: string;
  description: string;
  body: string;
  row: Tqc1Row;
}

function commentResource(
  name: string,
  identifier: string,
  body: string,
  description: string
): Resource {
  return {
    service: TQC1_SERVICE,
    name,
    identifier,
    data64: utf8ToBase64(body),
    description,
  };
}

/**
 * A new comment (and the thread's subject record when it has none), ready to
 * send. With `tip`, the comment carries a payment already made: the token in
 * its description and the field in its body. The same input always gives the
 * same resources, so a comment that failed can be sent again as it was.
 */
export async function prepareComment({
  subject,
  myName,
  text,
  parent,
  publisher,
  mentions = [],
  tags = [],
  hasSubjectRecord,
  C = newCommentId(),
  tip = null,
}: {
  subject: string;
  myName: string;
  text: string;
  parent: { C: string; name: string } | null;
  publisher: string;
  mentions?: string[];
  tags?: string[];
  hasSubjectRecord: boolean;
  /** The comment's id, when it was chosen beforehand. */
  C?: string;
  tip?: BodyTip | null;
}): Promise<PreparedComment> {
  const S = await threadKey(subject);
  const identifier = commentIdentifier(S, parent?.C ?? '0', C);
  const answered = parent ? parent.name : publisher;
  const answersKey = await nameKey(answered);
  const others = mentions.filter(
    (name) => name.trim().toLowerCase() !== answered.trim().toLowerCase()
  );
  const mentionKeys = [
    ...new Set(await Promise.all(others.map((name) => nameKey(name)))),
  ].slice(0, 3);
  const description = buildDescription({
    app: COMMENTS_APP,
    answersKey,
    mentionKeys,
    tags,
    tip: tip
      ? { amountText: tipAmountText(tip.amount), signature: tip.signature }
      : null,
    text,
  });
  const body = buildBody({ text, extras: tip ? bodyTipField(tip) : undefined });
  const now = Date.now();
  const row: Tqc1Row = {
    name: myName,
    identifier,
    service: TQC1_SERVICE,
    size: listedSize(encoder.encode(body).length),
    created: now,
    updated: null,
    metadata: { description },
  };
  rememberBody(row, body);
  const resources = [commentResource(myName, identifier, body, description)];
  const rows = [row];
  if (!hasSubjectRecord) {
    const record = subjectRecordPublish(subject, S, myName, now);
    resources.push(...record.resources);
    rows.push(...record.rows);
  }
  return { S, C, identifier, description, body, resources, rows, row };
}

function subjectRecordPublish(
  subject: string,
  S: string,
  myName: string,
  now: number
): PreparedPublish {
  const record = buildSubjectRecord(subject, S);
  return {
    S,
    resources: [
      commentResource(
        myName,
        record.identifier,
        record.body,
        record.description
      ),
    ],
    rows: [
      {
        name: myName,
        identifier: record.identifier,
        service: TQC1_SERVICE,
        size: listedSize(encoder.encode(record.body).length),
        created: now,
        updated: null,
        metadata: { description: record.description },
      },
    ],
  };
}

/**
 * The thread's subject record on its own, ready to send: for a thread whose
 * first comment went out without it. The same as prepareComment's.
 */
export async function prepareSubjectRecord({
  subject,
  myName,
}: {
  subject: string;
  myName: string;
}): Promise<PreparedPublish> {
  return subjectRecordPublish(
    subject,
    await threadKey(subject),
    myName,
    Date.now()
  );
}

/** How long a comment's missing subject record is offered: a day. */
const OWED_TTL_MS = 24 * 60 * 60_000;
const OWED_KEY = 'subwire_tqc1_subject_owed';

/** A comment published here without its thread's subject record. */
export interface OwedSubjectRecord {
  /** The name that published the comment. */
  name: string;
  subject: string;
  C: string;
  since: number;
}

let owedRecords: Map<string, OwedSubjectRecord> | null = null;

// Kept in localStorage too, so the offer survives Hub reloading the app.
function owedStore(): Map<string, OwedSubjectRecord> {
  if (owedRecords) return owedRecords;
  owedRecords = new Map();
  try {
    const raw = localStorage.getItem(OWED_KEY);
    const saved = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    for (const [S, value] of Object.entries(saved || {})) {
      const entry = value as Partial<OwedSubjectRecord> | null;
      if (
        entry &&
        typeof entry.name === 'string' &&
        typeof entry.subject === 'string' &&
        typeof entry.C === 'string' &&
        typeof entry.since === 'number'
      ) {
        const { name, subject, C, since } = entry;
        owedRecords.set(S, { name, subject, C, since });
      }
    }
  } catch {
    // Storage can be off or full: the offer then lasts for this visit only.
  }
  return owedRecords;
}

function saveOwed() {
  const store = owedStore();
  const now = Date.now();
  for (const [S, entry] of store) {
    if (now - entry.since >= OWED_TTL_MS) store.delete(S);
  }
  try {
    if (store.size) {
      localStorage.setItem(OWED_KEY, JSON.stringify(Object.fromEntries(store)));
    } else {
      localStorage.removeItem(OWED_KEY);
    }
  } catch {
    // See owedStore.
  }
}

/** The subject record a comment published here still owes its thread. */
export function owedSubjectRecord(S: string): OwedSubjectRecord | null {
  const entry = owedStore().get(S);
  if (!entry) return null;
  if (Date.now() - entry.since >= OWED_TTL_MS) {
    saveOwed();
    return null;
  }
  return entry;
}

export function oweSubjectRecord(S: string, entry: OwedSubjectRecord) {
  owedStore().set(S, entry);
  saveOwed();
}

/** Any valid subject record is out, or the comment is gone. */
export function forgetOwedSubjectRecord(S: string) {
  if (owedStore().delete(S)) saveOwed();
}

/** A resource's key in Hub's answer: service, name and identifier. */
export const resourceKey = (resource: {
  service?: unknown;
  name?: unknown;
  identifier?: unknown;
}) =>
  `${String(resource.service ?? '')}|${String(resource.name ?? '').toLowerCase()}|${String(resource.identifier ?? '')}`;

/**
 * The resources Hub says it could not publish, when it published the others:
 * PUBLISH_MULTIPLE_QDN_RESOURCES resolves with
 * `{message, error: {unsuccessfulPublishes: [{identifier, service, name, reason}]}}`.
 * Null when the answer isn't that one.
 */
export function unsuccessfulPublishes(
  result: unknown
):
  | { identifier: string; service?: string; name?: string; reason?: unknown }[]
  | null {
  const error = (result as { error?: unknown } | null)?.error as
    | { unsuccessfulPublishes?: unknown }
    | null
    | undefined;
  const list =
    error && typeof error === 'object' ? error.unsuccessfulPublishes : null;
  if (!Array.isArray(list)) return null;
  return list.filter(
    (item): item is { identifier: string } =>
      !!item &&
      typeof (item as { identifier?: unknown }).identifier === 'string'
  );
}

/**
 * Sends resources together and says which ones didn't go out. Rejects when
 * nothing went out (declined, timed out, refused). A resource Hub lists as
 * failed without a service or name is matched by its identifier.
 */
export async function sendResourcesReportingFailures(
  resources: Resource[]
): Promise<{ failed: Resource[] }> {
  const request =
    resources.length === 1
      ? { action: 'PUBLISH_QDN_RESOURCE', ...resources[0] }
      : { action: 'PUBLISH_MULTIPLE_QDN_RESOURCES', resources };
  const result = await qortalRequest(request);
  const failures = resources.length > 1 ? unsuccessfulPublishes(result) : null;
  if (failures) {
    const failed = resources.filter((resource) =>
      failures.some((item) =>
        item.service && item.name
          ? resourceKey(item) === resourceKey(resource)
          : item.identifier === resource.identifier
      )
    );
    // Hub named nothing it was sent: treat it as a failure of the whole.
    if (!failed.length && failures.length) throw result;
    return { failed };
  }
  if (isHubError(result)) throw result;
  return { failed: [] };
}

/** One resource on its own, several in one request. Never with a progress modal. */
export async function sendResources(resources: Resource[]) {
  const request =
    resources.length === 1
      ? { action: 'PUBLISH_QDN_RESOURCE', ...resources[0] }
      : { action: 'PUBLISH_MULTIPLE_QDN_RESOURCES', resources };
  const result = await qortalRequest(request);
  if (isHubError(result)) throw result;
}

/**
 * New words for a comment already on QDN, all else kept as its writer left
 * it: the app it was written in, who it answers and who it names, where it
 * goes, its pictures and anything else in its body.
 */
export async function editCommentText({
  myName,
  identifier,
  text,
  mentions = [],
  tags = [],
}: {
  myName: string;
  identifier: string;
  text: string;
  mentions?: string[];
  tags?: string[];
}): Promise<PreparedPublish & { row: Tqc1Row }> {
  const id = parseCommentIdentifier(identifier);
  if (!id) throw new Error('That is not a comment.');
  const rows = await fetchThreadRows(id.S, { fresh: true });
  const row = rows.find(
    (candidate) =>
      candidate.identifier === identifier &&
      candidate.name.toLowerCase() === myName.toLowerCase()
  );
  const old = parseDescription(row?.metadata?.description);
  if (!row || !old || old.deleted) {
    throw new Error('That comment could not be found.');
  }
  // Its body says where it goes and holds its pictures: never guess them.
  const body = await readCommentBody(row);
  if (!body) throw new Error('That comment could not be read. Try again.');
  const { parent, media } = body;
  const extras = bodyExtras(body);
  // A tip stays as it was: the token as written, or, if a writer lost it,
  // rebuilt from the body's field. An edit never adds, changes or removes one.
  const bodyTip = readBodyTip(body);
  const tip: DescriptionTip | null = old.tip
    ? { amountText: old.tip.amountText, signature: old.tip.sigStart }
    : bodyTip
      ? {
          amountText: tipAmountText(bodyTip.amount),
          signature: bodyTip.signature,
        }
      : null;
  const newKeys = await Promise.all(mentions.map((name) => nameKey(name)));
  const mentionKeys = [...new Set([...old.mentions, ...newKeys])];
  const edited = Date.now();
  const description = buildDescription({
    app: old.app,
    answersKey: old.answers,
    mentionKeys,
    tags: tags.length ? tags : old.tags,
    hasMedia: Boolean(media?.length),
    tip,
    text,
  });
  const newBody = buildBody({ text, parent, media, edited, extras });
  const updated: Tqc1Row = {
    ...row,
    size: listedSize(encoder.encode(newBody).length),
    updated: edited,
    metadata: { ...row.metadata, description },
  };
  rememberBody(updated, newBody);
  return {
    S: id.S,
    resources: [
      commentResource(row.name, row.identifier, newBody, description),
    ],
    rows: [updated],
    row: updated,
  };
}

/** One byte over the comment, the way Qortal apps delete. */
export function deleteComment({
  myName,
  identifier,
  created,
}: {
  myName: string;
  identifier: string;
  created: number;
}): PreparedPublish {
  const id = parseCommentIdentifier(identifier);
  if (!id) throw new Error('That is not a comment.');
  const description = deletedDescription();
  return {
    S: id.S,
    resources: [
      {
        service: TQC1_SERVICE,
        name: myName,
        identifier,
        data64: DELETED_DATA64,
        description,
      },
    ],
    rows: [
      {
        name: myName,
        identifier,
        service: TQC1_SERVICE,
        size: 32,
        created,
        updated: Date.now(),
        metadata: { description },
      },
    ],
  };
}

/** The publisher's record: hidden and pinned comments, and whether the thread is closed. */
export async function prepareOwnerRecord({
  subject,
  myName,
  hidden,
  pinned,
  locked,
  created,
}: OwnerSettings & {
  subject: string;
  myName: string;
  /** When the record was first published, if it was. */
  created?: number | null;
}): Promise<PreparedPublish> {
  const S = await threadKey(subject);
  const record = buildOwnerRecord({ hidden, pinned, locked });
  const identifier = ownerIdentifier(S);
  const now = Date.now();
  const row: Tqc1Row = {
    name: myName,
    identifier,
    service: TQC1_SERVICE,
    size: listedSize(encoder.encode(record.body).length),
    created: created || now,
    updated: created ? now : null,
    metadata: { description: record.description },
  };
  rememberBody(row, record.body);
  return {
    S,
    resources: [
      commentResource(myName, identifier, record.body, record.description),
    ],
    rows: [row],
  };
}

/** For tests: forget every cached thread, body and pending comment. */
export function resetCommentCaches() {
  threadCache.clear();
  threadInflight.clear();
  bodyCache.clear();
  bodyInflight.clear();
  pendingRows = new Map();
  savePending();
}
