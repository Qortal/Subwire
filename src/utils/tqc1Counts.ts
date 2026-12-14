/**
 * Comment counts for a page of articles from one search: every comment made
 * since the oldest article on the page, grouped by thread. No comment is
 * older than its article, so the search holds every comment of those threads,
 * and of any newer article: a request for one waits for that search instead
 * of starting another.
 */
import {
  articleSubject,
  buildTree,
  threadKey,
  TQC1_PREFIX,
  TQC1_SERVICE,
  type Tqc1Row,
} from './tqc1';
import {
  fetchThreadRows,
  onThreadChange,
  peekThreadRows,
  primeThreadRows,
  withPending,
} from './tqc1Qdn';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

const COUNT_TTL_MS = 60_000;
const ROWS_TTL_MS = 30_000;
const BATCH_DELAY_MS = 40;
const FALLBACK_CONCURRENCY = 4;

export interface CountedArticle {
  name: string;
  identifier: string;
  created?: number;
}

/** One article's thread as a search found it. */
export interface ThreadComments {
  S: string;
  /** Every row of the thread, with comments published here laid over them */
  rows: Tqc1Row[];
  /** Comments that aren't deleted, as the cards count them */
  count: number;
}

interface Waiting {
  S: string;
  created: number;
  /** If the search fails, search this thread on its own instead of failing */
  fallback: boolean;
  resolve: (thread: ThreadComments) => void;
  reject: (error: unknown) => void;
}

interface Batch {
  /** The search holds every comment made after this time */
  after: number;
  waiting: Waiting[];
}

const countCache = new Map<string, { count: number; expires: number }>();
let queue: Waiting[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
// Searches still running, which later requests can wait for
const running = new Set<Batch>();

// A comment published or deleted here changes the count at once.
onThreadChange((S) => {
  countCache.delete(S);
});

/** Comments in rows of one thread that aren't deleted. */
export const countRows = (S: string, rows: Tqc1Row[]) =>
  buildTree(rows, S).count;

export const articleThreadKey = (article: CountedArticle) =>
  threadKey(articleSubject(article.name, article.identifier));

function remember(S: string, count: number) {
  countCache.set(S, { count, expires: Date.now() + COUNT_TTL_MS });
  return count;
}

const counted = (S: string, rows: Tqc1Row[]): ThreadComments => ({
  S,
  rows,
  count: remember(S, countRows(S, rows)),
});

async function searchEachThread(list: Waiting[]) {
  const keys = [...new Set(list.map((w) => w.S))];
  const threads = new Map<string, ThreadComments>();
  let next = 0;
  const worker = async () => {
    while (next < keys.length) {
      const S = keys[next];
      next += 1;
      try {
        threads.set(S, counted(S, await fetchThreadRows(S)));
      } catch {
        threads.set(S, { S, rows: [], count: 0 });
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(FALLBACK_CONCURRENCY, keys.length) }, worker)
  );
  for (const w of list) {
    w.resolve(threads.get(w.S) ?? { S: w.S, rows: [], count: 0 });
  }
}

/** The search's rows of each waiting thread, kept for the thread view too. */
function groupThreads(result: Tqc1Row[], waiting: Waiting[]) {
  const byThread = new Map<string, Tqc1Row[]>();
  for (const w of waiting) byThread.set(w.S, []);
  for (const row of result) {
    if (typeof row?.identifier !== 'string') continue;
    if (typeof row.name !== 'string') continue;
    // tqc1-{16 hex}-…
    const S = row.identifier.slice(TQC1_PREFIX.length, TQC1_PREFIX.length + 16);
    const rows = byThread.get(S);
    if (rows && row.identifier.startsWith(`${TQC1_PREFIX}${S}-`)) {
      rows.push(row);
    }
  }
  const expires = Date.now() + ROWS_TTL_MS;
  const threads = new Map<string, ThreadComments>();
  for (const [S, rows] of byThread) {
    primeThreadRows(S, rows, expires);
    threads.set(S, counted(S, withPending(S, rows)));
  }
  return threads;
}

async function flush() {
  timer = null;
  const waiting = queue;
  queue = [];
  if (!waiting.length) return;
  const batch: Batch = {
    after: Math.min(...waiting.map((w) => w.created)) - 1,
    waiting,
  };
  running.add(batch);
  let threads: Map<string, ThreadComments>;
  try {
    const result = await qortalRequest({
      action: 'SEARCH_QDN_RESOURCES',
      service: TQC1_SERVICE,
      identifier: TQC1_PREFIX,
      prefix: true,
      mode: 'ALL',
      includeMetadata: true,
      excludeBlocked: true,
      ...(batch.after > 0 ? { after: batch.after } : {}),
      limit: 0,
    });
    // Nobody joins once the answer is here
    running.delete(batch);
    if (!Array.isArray(result)) throw new Error('No search results');
    threads = groupThreads(result as Tqc1Row[], batch.waiting);
  } catch (error) {
    running.delete(batch);
    // Cards search their threads one by one; the rest fail, to try again
    // later with one search
    for (const w of batch.waiting) if (!w.fallback) w.reject(error);
    const fallback = batch.waiting.filter((w) => w.fallback);
    if (fallback.length) await searchEachThread(fallback);
    return;
  }
  for (const w of batch.waiting) {
    w.resolve(threads.get(w.S) as ThreadComments);
  }
}

/** Waits for a search holding the thread: one already running, or the next. */
function enqueue(S: string, created: number, fallback: boolean) {
  return new Promise<ThreadComments>((resolve, reject) => {
    const waiting: Waiting = { S, created, fallback, resolve, reject };
    for (const batch of running) {
      // Every comment of an article made after `after` is in that search
      if (batch.after <= 0 || created > batch.after) {
        batch.waiting.push(waiting);
        return;
      }
    }
    queue.push(waiting);
    if (!timer) timer = setTimeout(flush, BATCH_DELAY_MS);
  });
}

/** Without a known publish time, a thread search tells the count. */
async function countOne(S: string) {
  return remember(S, countRows(S, await fetchThreadRows(S)));
}

/**
 * An article's comment count. Requests made together (a page of cards) share
 * one search; a known thread is served from memory.
 */
export async function requestCommentCount(
  article: CountedArticle,
  { thread = false }: { thread?: boolean } = {}
): Promise<number> {
  const S = await articleThreadKey(article);
  const cached = countCache.get(S);
  if (cached && cached.expires > Date.now()) return cached.count;
  const rows = peekThreadRows(S);
  if (rows) return remember(S, countRows(S, rows));
  if (thread || !article.created) return countOne(S).catch(() => 0);
  return (await enqueue(S, article.created, true)).count;
}

/**
 * An article's whole thread, to see who commented. Requests made together
 * share one search with the cards' counts, and a thread already here comes
 * from memory. Fails if that search fails, instead of searching each thread
 * on its own.
 */
export async function requestThread(
  article: CountedArticle
): Promise<ThreadComments> {
  const S = await articleThreadKey(article);
  const rows = peekThreadRows(S);
  if (rows) return counted(S, rows);
  if (!article.created) return counted(S, await fetchThreadRows(S));
  return enqueue(S, article.created, false);
}

/** The thread's count from the rows here (after a change made on this page). */
export async function recountThread(S: string): Promise<number> {
  const rows = peekThreadRows(S) ?? (await fetchThreadRows(S));
  return remember(S, countRows(S, rows));
}
