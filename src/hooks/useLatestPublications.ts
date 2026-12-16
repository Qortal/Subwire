import { useEffect, useMemo, useRef, useState } from 'react';
import { QortalMetadata, useGlobal } from 'qapp-core';
import {
  ENTITY_ARTICLE,
  ENTITY_EPISODE,
  ENTITY_ROOT,
} from '../utils/articleQdn';
import { SERVICE_DOCUMENT } from '../constants/qdn';

const NO_NAMES: readonly string[] = [];
/** Pages read per list before giving up on filling the section */
const MAX_PAGES = 5;
const MIN_PAGE_SIZE = 20;

const byNewest = (a: QortalMetadata, b: QortalMetadata) =>
  (b.created || 0) - (a.created || 0);

/**
 * The newest public essays and episodes, using the same identifier prefixes
 * as the Discover page. Returns null while loading.
 *
 * Publications by `excludeNames` (compared case-insensitively) are left out,
 * and further pages are read until `limit` publications are found, the
 * lists end, or MAX_PAGES pages have been read.
 */
export function useLatestPublications(
  limit = 4,
  excludeNames: readonly string[] = NO_NAMES
) {
  const { identifierOperations, lists } = useGlobal();
  const [publications, setPublications] = useState<QortalMetadata[] | null>(
    null
  );
  const [hasError, setHasError] = useState(false);

  // Keep the latest helpers without re-running the search when their
  // identity changes
  const identifierOperationsRef = useRef(identifierOperations);
  const listsRef = useRef(lists);
  identifierOperationsRef.current = identifierOperations;
  listsRef.current = lists;
  const isReady = !!identifierOperations && !!lists;

  // A stable key, so a new array with the same names doesn't search again
  const excludeKey = useMemo(
    () =>
      Array.from(new Set(excludeNames.map((name) => name.trim().toLowerCase())))
        .sort()
        .join('\n'),
    [excludeNames]
  );

  useEffect(() => {
    const operations = identifierOperationsRef.current;
    const resourceLists = listsRef.current;
    if (!isReady || !operations || !resourceLists) return;

    let cancelled = false;
    const excluded = new Set(excludeKey ? excludeKey.split('\n') : []);
    const isShown = (metadata: QortalMetadata) =>
      !excluded.has((metadata.name || '').trim().toLowerCase());
    const filtering = excluded.size > 0;
    const pageSize = filtering ? Math.max(limit * 3, MIN_PAGE_SIZE) : limit;

    const fetchLatest = async () => {
      try {
        const prefixes = await Promise.all([
          operations.buildSearchPrefix(ENTITY_ARTICLE, ENTITY_ROOT),
          operations.buildSearchPrefix(ENTITY_EPISODE, ENTITY_ROOT),
        ]);
        const feeds = prefixes
          .filter((prefix): prefix is string => !!prefix)
          .map((prefix) => ({
            prefix,
            items: [] as QortalMetadata[],
            done: false,
          }));

        let shown: QortalMetadata[] = [];
        for (let page = 0; page < (filtering ? MAX_PAGES : 1); page++) {
          const pending = feeds.filter((feed) => !feed.done);
          const pages = await Promise.all(
            pending.map((feed) =>
              resourceLists.fetchResourcesResultsOnly({
                service: SERVICE_DOCUMENT,
                identifier: feed.prefix,
                prefix: true,
                reverse: true,
                limit: pageSize,
                offset: feed.items.length,
              })
            )
          );
          if (cancelled) return;
          pending.forEach((feed, index) => {
            const results = (pages[index] ?? []).filter(Boolean);
            feed.items.push(...results);
            if (results.length < pageSize) feed.done = true;
          });

          shown = feeds
            .flatMap((feed) => feed.items)
            .filter(isShown)
            .sort(byNewest);
          // A publication is in its final place once every list that may
          // hold more has been read past it
          const floor = Math.max(
            ...feeds
              .filter((feed) => !feed.done)
              .map((feed) => feed.items[feed.items.length - 1]?.created || 0)
          );
          const settled = shown.filter((item) => (item.created || 0) >= floor);
          if (settled.length >= limit) break;
          if (feeds.every((feed) => feed.done)) break;
        }

        if (!cancelled) {
          setPublications(shown.slice(0, limit));
          setHasError(false);
        }
      } catch (error) {
        console.error('Error loading latest publications:', error);
        if (!cancelled) {
          setPublications([]);
          setHasError(true);
        }
      }
    };

    fetchLatest();
    return () => {
      cancelled = true;
    };
  }, [isReady, limit, excludeKey]);

  return { publications, hasError };
}
