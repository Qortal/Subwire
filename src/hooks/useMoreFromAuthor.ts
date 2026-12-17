import { useEffect, useRef, useState } from 'react';
import { QortalMetadata, useGlobal } from 'qapp-core';
import {
  ENTITY_ARTICLE,
  ENTITY_EPISODE,
  ENTITY_ROOT,
} from '../utils/articleQdn';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

// Deleted publications are overwritten with 'RA==', which QDN stores as 32 bytes
const DELETED_SIZE = 32;

// A few extra per search, to make up for deleted ones and the current article
const SEARCH_LIMIT = 6;

export interface AuthorPublication extends QortalMetadata {
  type: 'essay' | 'episode';
}

/**
 * The author's latest public essays and episodes, from two small metadata
 * searches (QDN title and description only, no article downloads).
 *
 * @param name - The author's exact name
 * @param excludeIdentifier - The article being read, left out of the list
 * @param count - How many to return
 * @returns The publications, newest first, or null while loading
 */
export function useMoreFromAuthor(
  name: string | undefined,
  excludeIdentifier: string | undefined,
  count = 3
): AuthorPublication[] | null {
  const { identifierOperations } = useGlobal();
  const [items, setItems] = useState<AuthorPublication[] | null>(null);
  // Read through a ref: only its presence should start a search, not each
  // new object identity
  const operationsRef = useRef(identifierOperations);
  operationsRef.current = identifierOperations;
  const hasOperations = !!identifierOperations;

  useEffect(() => {
    const operations = operationsRef.current;
    if (!name || !operations) return;
    let cancelled = false;
    setItems(null);

    const search = async (
      entity: string,
      type: AuthorPublication['type']
    ): Promise<AuthorPublication[]> => {
      const prefix = await operations.buildSearchPrefix(entity, ENTITY_ROOT);
      if (!prefix) return [];
      const results = await qortalRequest({
        action: 'SEARCH_QDN_RESOURCES',
        service: 'DOCUMENT',
        name,
        exactMatchNames: true,
        identifier: prefix,
        prefix: true,
        mode: 'ALL',
        reverse: true,
        limit: SEARCH_LIMIT,
        excludeBlocked: true,
        // Hub reads includeMetadata, Core's own API reads includemetadata
        includeMetadata: true,
        includemetadata: true,
      });
      return Array.isArray(results)
        ? (results as QortalMetadata[]).map((item) => ({ ...item, type }))
        : [];
    };

    Promise.all([
      search(ENTITY_ARTICLE, 'essay'),
      search(ENTITY_EPISODE, 'episode'),
    ])
      .then(([essays, episodes]) => {
        if (cancelled) return;
        setItems(
          [...essays, ...episodes]
            .filter(
              (item) =>
                item.size !== DELETED_SIZE &&
                item.identifier !== excludeIdentifier &&
                item.name === name
            )
            .sort((a, b) => b.created - a.created)
            .slice(0, count)
        );
      })
      .catch((error) => {
        console.error('Failed to load more from this author:', error);
        if (!cancelled) setItems([]);
      });

    return () => {
      cancelled = true;
    };
  }, [name, excludeIdentifier, count, hasOperations]);

  return items;
}
