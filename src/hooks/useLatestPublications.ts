import { useEffect, useRef, useState } from 'react';
import { QortalMetadata, useGlobal } from 'qapp-core';
import {
  ENTITY_ARTICLE,
  ENTITY_EPISODE,
  ENTITY_ROOT,
} from '../utils/articleQdn';
import { SERVICE_DOCUMENT } from '../constants/qdn';

/**
 * The newest public essays and episodes, using the same identifier prefixes
 * as the Discover page. Returns null while loading.
 */
export function useLatestPublications(limit = 4) {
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

  useEffect(() => {
    const operations = identifierOperationsRef.current;
    const resourceLists = listsRef.current;
    if (!isReady || !operations || !resourceLists) return;

    let cancelled = false;

    const fetchLatest = async () => {
      try {
        const prefixes = await Promise.all([
          operations.buildSearchPrefix(ENTITY_ARTICLE, ENTITY_ROOT),
          operations.buildSearchPrefix(ENTITY_EPISODE, ENTITY_ROOT),
        ]);

        const results = await Promise.all(
          prefixes
            .filter((prefix): prefix is string => !!prefix)
            .map((prefix) =>
              resourceLists.fetchResourcesResultsOnly({
                service: SERVICE_DOCUMENT,
                identifier: prefix,
                prefix: true,
                reverse: true,
                limit,
              })
            )
        );

        const latest = results
          .flat()
          .filter(Boolean)
          .sort((a, b) => (b.created || 0) - (a.created || 0))
          .slice(0, limit);

        if (!cancelled) {
          setPublications(latest);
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
  }, [isReady, limit]);

  return { publications, hasError };
}
