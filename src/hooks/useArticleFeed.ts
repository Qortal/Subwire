import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  QortalMetadata,
  QortalSearchParams,
  useGlobal,
  useListReturn,
} from 'qapp-core';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

// Same limits qapp-core's lists use: deleted resources are 32 bytes, and
// anything over 5 MB is left out of lists.
const DELETED_RESOURCE_SIZE = 32;
const MAX_RESOURCE_SIZE = 5 * 1024 * 1024;
// How long a loaded feed is reused when coming back to the page.
const FEED_CACHE_MS = 5 * 60 * 1000;

interface SourceState {
  params: QortalSearchParams;
  buffer: QortalMetadata[];
  before?: number;
  done: boolean;
  // The last search failed. The source isn't done: the items it would have
  // returned are still missing, so the feed can't go past them.
  error: boolean;
}

interface FeedState {
  key: string;
  expiry: number;
  sources: SourceState[];
  items: QortalMetadata[];
  seen: Set<string>;
  hasMore: boolean;
  pending: Promise<void> | null;
}

// Survives page changes, so going back to a list shows the same items.
const feeds = new Map<string, FeedState>();

export const feedScrollKey = (listName: string) =>
  `scroll-position-${listName}`;

const isListable = (item: QortalMetadata) =>
  item.size !== DELETED_RESOURCE_SIZE && item.size < MAX_RESOURCE_SIZE;

const hasLoadError = (state: FeedState) =>
  state.sources.some((source) => source.error);

async function fillSource(source: SourceState, pageSize: number) {
  while (!source.done && source.buffer.length < pageSize) {
    let response: unknown = null;
    try {
      response = await qortalRequest({
        action: 'SEARCH_QDN_RESOURCES',
        mode: 'ALL',
        ...source.params,
        limit: pageSize,
        before: source.before,
        includeMetadata: true,
        excludeBlocked: true,
      });
    } catch (error) {
      console.error('Failed to search publications:', error);
    }
    if (!Array.isArray(response)) {
      // Keep the place, so a retry asks for the same page again.
      source.error = true;
      break;
    }
    if (response.length === 0) {
      source.done = true;
      break;
    }
    const results = response as QortalMetadata[];
    source.before = results[results.length - 1].created;
    source.buffer.push(...results.filter(isListable));
    if (results.length < pageSize) source.done = true;
  }
}

// Takes the newest items across all sources, the way qapp-core merges a
// primary search with its secondary sources.
function takeNewest(
  state: FeedState,
  page: QortalMetadata[],
  pageSize: number,
  dedupeByIdentifier: boolean
) {
  while (page.length < pageSize) {
    // A source that may still have newer items must be refilled first. A
    // source whose search failed stops the page here too, so no older items
    // from the other sources are shown ahead of the ones it is missing.
    if (state.sources.some((s) => !s.done && s.buffer.length === 0)) return;
    let newest: SourceState | null = null;
    for (const source of state.sources) {
      if (
        source.buffer.length > 0 &&
        (!newest || source.buffer[0].created > newest.buffer[0].created)
      ) {
        newest = source;
      }
    }
    if (!newest) return;
    const item = newest.buffer.shift() as QortalMetadata;
    const key = dedupeByIdentifier
      ? item.identifier
      : `${item.service}-${item.name}-${item.identifier}`;
    if (state.seen.has(key)) continue;
    state.seen.add(key);
    page.push(item);
  }
}

async function loadNextPage(
  state: FeedState,
  pageSize: number,
  dedupeByIdentifier: boolean
) {
  // Loading a page again after a failure retries the failed searches.
  for (const source of state.sources) source.error = false;
  const page: QortalMetadata[] = [];
  for (let round = 0; round < 5 && page.length < pageSize; round++) {
    await Promise.all(
      state.sources
        .filter((s) => !s.done && !s.error && s.buffer.length < pageSize)
        .map((s) => fillSource(s, pageSize))
    );
    takeNewest(state, page, pageSize, dedupeByIdentifier);
    if (state.sources.every((s) => s.done && s.buffer.length === 0)) break;
    if (state.sources.some((s) => s.error && s.buffer.length === 0)) break;
  }
  // Items already shown stay, even when this page failed.
  state.items = [...state.items, ...page];
  state.hasMore = state.sources.some((s) => !s.done || s.buffer.length > 0);
  state.expiry = Date.now() + FEED_CACHE_MS;
}

// Forgets feeds that can no longer be reused, so visiting many profiles
// doesn't keep every list in memory.
function pruneFeeds() {
  const now = Date.now();
  for (const [listName, state] of feeds) {
    if (!state.pending && state.expiry <= now) feeds.delete(listName);
  }
}

interface UseArticleFeedOptions {
  listName: string;
  // null while the search identifiers are still being built.
  sources: QortalSearchParams[] | null;
  pageSize?: number;
  dedupeByIdentifier?: boolean;
}

/**
 * Lists publications from one or more QDN searches, newest first, using only
 * the search results (with their QDN title and description). Unlike
 * qapp-core's ResourceListDisplay it does not download every article: each
 * card fetches its own JSON when it comes into view.
 *
 * Items go into qapp-core's list store under `listName`, so articles that
 * were just published or deleted show up the same way as before.
 */
export function useArticleFeed({
  listName,
  sources,
  pageSize = 20,
  dedupeByIdentifier = false,
}: UseArticleFeedOptions) {
  const { lists } = useGlobal();
  const addList = lists.addList;
  const items = useListReturn(listName);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [isRestored, setIsRestored] = useState(false);
  // Bumped by resetSearch, so the effect below searches again
  const [reloadToken, setReloadToken] = useState(0);

  const key = useMemo(
    () =>
      sources
        ? JSON.stringify({ sources, pageSize, dedupeByIdentifier })
        : null,
    [sources, pageSize, dedupeByIdentifier]
  );

  useEffect(() => {
    if (!key) {
      setIsLoading(true);
      return;
    }
    let active = true;
    let state = feeds.get(listName);
    // A feed whose first page failed has nothing to show, so the next visit
    // searches again. One with items keeps them and offers a retry.
    const canReuse =
      !!state &&
      state.key === key &&
      (!!state.pending ||
        (state.expiry > Date.now() &&
          !(hasLoadError(state) && state.items.length === 0)));

    if (!state || !canReuse) {
      const { sources: parsedSources } = JSON.parse(key) as {
        sources: QortalSearchParams[];
      };
      const fresh: FeedState = {
        key,
        expiry: 0,
        sources: parsedSources.map((params) => ({
          params,
          buffer: [],
          done: false,
          error: false,
        })),
        items: [],
        seen: new Set(),
        hasMore: false,
        pending: null,
      };
      fresh.pending = loadNextPage(fresh, pageSize, dedupeByIdentifier)
        .then(() => {
          if (feeds.get(listName) === fresh) addList(listName, fresh.items);
        })
        .finally(() => {
          fresh.pending = null;
        });
      pruneFeeds();
      feeds.set(listName, fresh);
      state = fresh;
      sessionStorage.removeItem(feedScrollKey(listName));
      setIsRestored(false);
    } else if (!state.pending || state.items.length > 0) {
      // Show what was loaded, even if the next page is still on its way.
      addList(listName, state.items);
      setIsRestored(true);
    }

    const current = state;
    const hasItems = current.items.length > 0;
    setIsLoading(!!current.pending && !hasItems);
    setIsLoadingMore(!!current.pending && hasItems);
    setLoadError(!current.pending && hasLoadError(current));
    (current.pending ?? Promise.resolve()).then(() => {
      if (!active || feeds.get(listName) !== current) return;
      setHasMore(current.hasMore);
      setLoadError(hasLoadError(current));
      setIsLoading(false);
      setIsLoadingMore(false);
    });

    return () => {
      active = false;
    };
  }, [key, listName, pageSize, dedupeByIdentifier, addList, reloadToken]);

  // Drops the cached feed and searches again (the list's Retry)
  const resetSearch = useCallback(() => {
    feeds.delete(listName);
    setReloadToken((token) => token + 1);
  }, [listName]);

  // Also the retry after a failed page: it searches that page again.
  const loadMore = useCallback(async () => {
    const state = feeds.get(listName);
    if (!state || state.key !== key || state.pending || !state.hasMore) return;
    setIsLoadingMore(true);
    setLoadError(false);
    state.pending = loadNextPage(state, pageSize, dedupeByIdentifier);
    try {
      await state.pending;
    } finally {
      state.pending = null;
    }
    if (feeds.get(listName) === state) {
      addList(listName, state.items);
      setHasMore(state.hasMore);
      setLoadError(hasLoadError(state));
    }
    setIsLoadingMore(false);
  }, [key, listName, pageSize, dedupeByIdentifier, addList]);

  return {
    items,
    isLoading,
    isLoadingMore,
    hasMore,
    loadError,
    loadMore,
    isRestored,
    resetSearch,
  };
}
