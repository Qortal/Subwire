/**
 * Comment counts for a page of articles from one search: every comment made
 * since the oldest article on the page, grouped by thread. No comment is
 * older than its article, so the search holds every comment of those threads.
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

interface Waiting {
  S: string;
  created: number;
  resolve: (count: number) => void;
}

const countCache = new Map<string, { count: number; expires: number }>();
let queue: Waiting[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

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

async function countEachThread(list: Waiting[]) {
  const keys = [...new Set(list.map((w) => w.S))];
  const counts = new Map<string, number>();
  let next = 0;
  const worker = async () => {
    while (next < keys.length) {
      const S = keys[next];
      next += 1;
      try {
        counts.set(S, remember(S, countRows(S, await fetchThreadRows(S))));
      } catch {
        counts.set(S, 0);
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(FALLBACK_CONCURRENCY, keys.length) }, worker)
  );
  for (const w of list) w.resolve(counts.get(w.S) ?? 0);
}

async function flush() {
  timer = null;
  const list = queue;
  queue = [];
  if (!list.length) return;
  try {
    const after = Math.min(...list.map((w) => w.created)) - 1;
    const result = await qortalRequest({
      action: 'SEARCH_QDN_RESOURCES',
      service: TQC1_SERVICE,
      identifier: TQC1_PREFIX,
      prefix: true,
      mode: 'ALL',
      includeMetadata: true,
      excludeBlocked: true,
      ...(after > 0 ? { after } : {}),
      limit: 0,
    });
    if (!Array.isArray(result)) throw new Error('No search results');
    const byThread = new Map<string, Tqc1Row[]>();
    for (const w of list) byThread.set(w.S, []);
    for (const row of result as Tqc1Row[]) {
      if (typeof row?.identifier !== 'string') continue;
      if (typeof row.name !== 'string') continue;
      // tqc1-{16 hex}-…
      const S = row.identifier.slice(
        TQC1_PREFIX.length,
        TQC1_PREFIX.length + 16
      );
      const rows = byThread.get(S);
      if (rows && row.identifier.startsWith(`${TQC1_PREFIX}${S}-`)) {
        rows.push(row);
      }
    }
    const expires = Date.now() + ROWS_TTL_MS;
    for (const [S, rows] of byThread) {
      primeThreadRows(S, rows, expires);
      remember(S, countRows(S, withPending(S, rows)));
    }
    for (const w of list) w.resolve(countCache.get(w.S)?.count ?? 0);
  } catch {
    await countEachThread(list);
  }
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
  return new Promise<number>((resolve) => {
    queue.push({ S, created: article.created as number, resolve });
    if (!timer) timer = setTimeout(flush, BATCH_DELAY_MS);
  });
}

/** The thread's count from the rows here (after a change made on this page). */
export async function recountThread(S: string): Promise<number> {
  const rows = peekThreadRows(S) ?? (await fetchThreadRows(S));
  return remember(S, countRows(S, rows));
}
