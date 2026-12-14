import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { QortalMetadata, QortalSearchParams, useGlobal } from 'qapp-core';
import { loadArticleLikes } from './useCardLikeCount';
import { articleThreadKey, requestCommentCount } from '../utils/tqc1Counts';
import {
  fetchOwnerBody,
  fetchThreadRows,
  flattenNodes,
  peekThreadRows,
} from '../utils/tqc1Qdn';
import { applyOwner, buildTree } from '../utils/tqc1';
import {
  countCommenters,
  countLikers,
  type Engagement,
  type Rankable,
} from '../utils/engagementRank';
import {
  ENTITY_ARTICLE,
  ENTITY_EPISODE,
  ENTITY_ROOT,
} from '../utils/articleQdn';
import {
  buildIndexPrefixes,
  classify,
  type PubKind,
} from '../utils/searchIndex';
import { SERVICE_DOCUMENT } from '../constants/qdn';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

/** How many of the newest publications sorting looks at. */
export const WINDOW_SIZE = 200;
// Searches and counts are reused this long, like the cards' like counts.
const CACHE_MS = 5 * 60 * 1000;
// Same limits as the feeds: a deleted publication is 32 bytes, and lists
// leave out anything over 5 MB.
const DELETED_SIZE = 32;
const MAX_SIZE = 5 * 1024 * 1024;
// Threads read at once when the shared comment search left no rows.
const THREAD_CONCURRENCY = 4;

export interface RankedPublication extends Rankable {
  item: QortalMetadata;
  /** Essay or episode, read from the identifier */
  kind: PubKind | null;
  /** For subscribers only, where comments are off */
  group: boolean;
  /** Every like and comment, as the cards count them */
  likeCount: number;
  commentCount: number;
}

export interface PublicationWindow {
  /** Newest first */
  publications: RankedPublication[];
  /** When the counts were read; trending measures ages from here */
  loadedAt: number;
}

type Helpers = Pick<
  ReturnType<typeof useGlobal>,
  'identifierOperations' | 'lists'
>;

const isListable = (item: QortalMetadata) =>
  item.size !== DELETED_SIZE && item.size < MAX_SIZE;

// Limit, order and paging don't change which publications a search holds.
const searchKey = (params: QortalSearchParams) =>
  JSON.stringify([
    params.service,
    params.identifier,
    !!params.prefix,
    params.name ?? null,
    [...(params.names ?? [])].sort(),
    !!params.exactMatchNames,
  ]);

const windowKey = (sources: readonly QortalSearchParams[]) =>
  JSON.stringify(sources.map(searchKey).sort());

interface Cached<T> {
  expires: number;
  promise: Promise<T>;
  value?: T;
}

// Shared by every list and section: Home's trending and Discover's public
// tabs read the same two searches.
const searches = new Map<string, Cached<QortalMetadata[]>>();
const windows = new Map<string, Cached<PublicationWindow>>();

function cached<T>(
  store: Map<string, Cached<T>>,
  key: string,
  load: () => Promise<T>
): Promise<T> {
  const hit = store.get(key);
  if (hit && hit.expires > Date.now()) return hit.promise;
  const entry: Cached<T> = { expires: Date.now() + CACHE_MS, promise: load() };
  store.set(key, entry);
  entry.promise.then(
    (value) => {
      entry.value = value;
    },
    () => {
      // A failure is never reused: the next visit or Retry searches again.
      if (store.get(key) === entry) store.delete(key);
    }
  );
  return entry.promise;
}

/** The source's newest publications, by search metadata only. */
function searchNewest(params: QortalSearchParams) {
  return cached(searches, searchKey(params), async () => {
    const response = await qortalRequest({
      action: 'SEARCH_QDN_RESOURCES',
      mode: 'ALL',
      ...params,
      limit: WINDOW_SIZE,
      reverse: true,
      includeMetadata: true,
      excludeBlocked: true,
    });
    if (!Array.isArray(response)) throw new Error('No search results');
    return (response as QortalMetadata[]).filter(isListable);
  });
}

async function eachLimited<T>(
  items: readonly T[],
  limit: number,
  run: (item: T) => Promise<void>
) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const item = items[next];
      next += 1;
      await run(item);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker)
  );
}

type CommentStats = Pick<Engagement, 'commenters' | 'comments'> & {
  count: number;
};

/**
 * Comments per article. Every count is asked for at once, so they share one
 * comment search with any cards asking now, and that search leaves each
 * thread's rows behind to count the readers in.
 */
async function loadCommentStats(items: readonly QortalMetadata[]) {
  const counts = await Promise.all(
    items.map((item) =>
      requestCommentCount({
        name: item.name,
        identifier: item.identifier,
        created: item.created,
      }).catch(() => 0)
    )
  );
  const stats = new Map<string, CommentStats>();
  items.forEach((item, index) => {
    stats.set(item.identifier, {
      count: counts[index],
      commenters: 0,
      comments: 0,
    });
  });
  await eachLimited(
    items.filter((_, index) => counts[index] > 0),
    THREAD_CONCURRENCY,
    async (item) => {
      try {
        const S = await articleThreadKey(item);
        // Read again only when the counts came from memory without rows
        const rows = peekThreadRows(S) ?? (await fetchThreadRows(S));
        let tree = buildTree(rows, S, { owner: item.name });
        if (tree.ownerRowNeedingBody) {
          const owner = await fetchOwnerBody(tree.ownerRowNeedingBody);
          if (owner) tree = applyOwner(tree, owner);
        }
        stats.set(item.identifier, {
          count: stats.get(item.identifier)?.count ?? 0,
          ...countCommenters(flattenNodes(tree.comments), item.name),
        });
      } catch (error) {
        console.error('Failed to read a comment thread:', error);
      }
    }
  );
  return stats;
}

async function loadWindow(
  sources: readonly QortalSearchParams[],
  helpers: Helpers,
  retry: boolean
): Promise<PublicationWindow> {
  const [results, prefixes] = await Promise.all([
    Promise.all(sources.map(searchNewest)),
    buildIndexPrefixes(helpers.identifierOperations),
  ]);
  const seen = new Set<string>();
  const picked: {
    item: QortalMetadata;
    kind: PubKind | null;
    group: boolean;
  }[] = [];
  for (const item of results.flat().sort((a, b) => b.created - a.created)) {
    if (picked.length >= WINDOW_SIZE) break;
    if (seen.has(item.identifier)) continue;
    seen.add(item.identifier);
    const type = classify(item.identifier, prefixes);
    picked.push({ item, kind: type?.kind ?? null, group: !!type?.group });
  }

  const loadedAt = Date.now();
  const [likes, comments] = await Promise.all([
    loadArticleLikes(
      picked.map(({ item }) => item.identifier),
      helpers,
      { retry }
    ),
    // Subscribers' publications have no comments
    loadCommentStats(
      picked.filter(({ group }) => !group).map(({ item }) => item)
    ),
  ]);
  if (!likes) throw new Error('Likes could not be loaded');

  return {
    loadedAt,
    publications: picked.map(({ item, kind, group }) => {
      const itemLikes = likes.get(item.identifier) ?? [];
      const itemComments = comments.get(item.identifier);
      return {
        item,
        kind,
        group,
        name: item.name,
        identifier: item.identifier,
        created: item.created,
        likers: countLikers(
          itemLikes.map((like) => like.name),
          item.name
        ),
        commenters: itemComments?.commenters ?? 0,
        comments: itemComments?.comments ?? 0,
        likeCount: itemLikes.length,
        commentCount: itemComments?.count ?? 0,
      };
    }),
  };
}

function cachedWindow(key: string | null) {
  const hit = key ? windows.get(key) : undefined;
  return hit && hit.expires > Date.now() ? (hit.value ?? null) : null;
}

const whenIdle = (run: () => void) => {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(run, { timeout: 1000 });
    return () => window.cancelIdleCallback(id);
  }
  const timer = setTimeout(run, 50);
  return () => clearTimeout(timer);
};

export type WindowStatus = 'loading' | 'ready' | 'error';

interface WindowState {
  key: string | null;
  status: WindowStatus;
  window: PublicationWindow | null;
}

/**
 * The newest publications of these sources (up to WINDOW_SIZE, from search
 * metadata only: no article is downloaded) with how many other readers like
 * and comment on each. Likes come from the cards' shared like search and
 * comments from one shared comment search. Kept for a few minutes, so coming
 * back shows the same list at once.
 *
 * @param sources - The searches to merge, or null while they are built
 * @param defer - Start once the browser is idle, after the page's own loads
 */
export function usePublicationWindow(
  sources: readonly QortalSearchParams[] | null,
  { defer = false }: { defer?: boolean } = {}
): {
  status: WindowStatus;
  window: PublicationWindow | null;
  retry: () => void;
} {
  const { identifierOperations, lists } = useGlobal();
  const key = useMemo(() => (sources ? windowKey(sources) : null), [sources]);
  const [state, setState] = useState<WindowState>(() => {
    const hit = cachedWindow(key);
    return { key, status: hit ? 'ready' : 'loading', window: hit };
  });
  const [attempt, setAttempt] = useState(0);
  // Read through refs: only the key and Retry start a load
  const sourcesRef = useRef(sources);
  sourcesRef.current = sources;
  const helpersRef = useRef<Helpers>({ identifierOperations, lists });
  helpersRef.current = { identifierOperations, lists };
  const isReady = !!identifierOperations && !!lists;

  useEffect(() => {
    const current = sourcesRef.current;
    if (!key || !current || !isReady) return;
    const hit = cachedWindow(key);
    if (hit) {
      setState((previous) =>
        previous.key === key && previous.window === hit
          ? previous
          : { key, status: 'ready', window: hit }
      );
      return;
    }
    let active = true;
    setState((previous) =>
      previous.key === key && previous.status === 'loading'
        ? previous
        : { key, status: 'loading', window: null }
    );
    const start = () =>
      cached(windows, key, () =>
        loadWindow(current, helpersRef.current, attempt > 0)
      ).then(
        (loaded) => {
          if (active) setState({ key, status: 'ready', window: loaded });
        },
        (error) => {
          console.error('Failed to rank publications:', error);
          if (active) setState({ key, status: 'error', window: null });
        }
      );
    let cancel: (() => void) | undefined;
    if (defer) cancel = whenIdle(start);
    else start();
    return () => {
      active = false;
      cancel?.();
    };
  }, [key, attempt, isReady, defer]);

  const retry = useCallback(() => {
    for (const params of sourcesRef.current ?? []) {
      searches.delete(searchKey(params));
    }
    if (key) windows.delete(key);
    setAttempt((count) => count + 1);
  }, [key]);

  if (state.key === key) return { ...state, retry };
  // New sources: one already loaded shows at once, before the effect runs
  const hit = cachedWindow(key);
  return { status: hit ? 'ready' : 'loading', window: hit, retry };
}

/** Every public essay and episode, as Discover's public tab searches them. */
export function usePublicSources(): QortalSearchParams[] | null {
  const { identifierOperations } = useGlobal();
  const [sources, setSources] = useState<QortalSearchParams[] | null>(null);
  const operationsRef = useRef(identifierOperations);
  operationsRef.current = identifierOperations;
  const hasOperations = !!identifierOperations;

  useEffect(() => {
    const operations = operationsRef.current;
    if (!operations) return;
    let active = true;
    Promise.all([
      operations.buildSearchPrefix(ENTITY_ARTICLE, ENTITY_ROOT),
      operations.buildSearchPrefix(ENTITY_EPISODE, ENTITY_ROOT),
    ])
      .then(([essays, episodes]) => {
        if (!active || !essays || !episodes) return;
        setSources(
          [essays, episodes].map((identifier) => ({
            service: SERVICE_DOCUMENT,
            identifier,
            prefix: true,
            reverse: true,
          }))
        );
      })
      .catch((error) => {
        console.error('Failed to build search prefixes:', error);
      });
    return () => {
      active = false;
    };
  }, [hasOperations]);

  return sources;
}
