import { useEffect, useState } from 'react';
import { useGlobal, useListReturn } from 'qapp-core';
import { buildLikeIdentifier } from './useArticleLikes';

type IdentifierOperations = Parameters<typeof buildLikeIdentifier>[0];

// Like identifiers by article identifier. They never change for an article,
// so a preview opened again shows its names at once.
const likeIdentifiers = new Map<string, string>();
const pending = new Map<string, Promise<string | null>>();

/**
 * Works out an article's like identifier ahead of its preview (two local
 * hashes, nothing fetched), so the names are there when it opens.
 */
export function warmLikeIdentifier(
  identifierOperations: IdentifierOperations | undefined,
  articleIdentifier: string
): Promise<string | null> {
  const known = likeIdentifiers.get(articleIdentifier);
  if (known) return Promise.resolve(known);
  if (!identifierOperations || !articleIdentifier) {
    return Promise.resolve(null);
  }
  let promise = pending.get(articleIdentifier);
  if (!promise) {
    promise = buildLikeIdentifier(identifierOperations, articleIdentifier)
      .then((identifier) => {
        if (identifier) likeIdentifiers.set(articleIdentifier, identifier);
        return identifier;
      })
      .catch(() => null)
      .finally(() => pending.delete(articleIdentifier));
    pending.set(articleIdentifier, promise);
  }
  return promise;
}

const sameName = (a?: string | null, b?: string | null) =>
  !!a && !!b && a.toLowerCase() === b.toLowerCase();

export interface CardLikers {
  /** False until the like list can be read (a moment, the first time). */
  isReady: boolean;
  /** Number of likes: the card's count. */
  total: number;
  /** Who liked it: the current name first when it did, then newest first. */
  names: string[];
  /** The current name as it liked the article, if it did. */
  you: string | null;
}

/**
 * Who liked an article, for its card's preview. Reads the like list the
 * card's count filled from its one search of every like (h('like') +
 * h(article identifier) in qapp-core's list store): nothing is fetched.
 */
export function useCardLikers(articleIdentifier: string): CardLikers {
  const { identifierOperations, auth } = useGlobal();
  // The lookup for this article, once it has finished (null if it failed).
  const [found, setFound] = useState<{
    article: string;
    identifier: string | null;
  } | null>(() => {
    const known = likeIdentifiers.get(articleIdentifier);
    return known ? { article: articleIdentifier, identifier: known } : null;
  });
  const lookup = found?.article === articleIdentifier ? found : null;
  const likeIdentifier = lookup?.identifier ?? null;

  useEffect(() => {
    if (lookup) return;
    let active = true;
    warmLikeIdentifier(identifierOperations, articleIdentifier).then(
      (identifier) => {
        if (active) setFound({ article: articleIdentifier, identifier });
      }
    );
    return () => {
      active = false;
    };
  }, [articleIdentifier, identifierOperations, lookup]);

  const likes = useListReturn(likeIdentifier);
  const userName = auth?.name ?? null;
  // Not memoized: useListReturn gives a new array on every render, and the
  // list is short.
  const you = likes.find((like) => sameName(like.name, userName))?.name ?? null;
  const others = likes
    .filter((like) => !!like.name && !sameName(like.name, userName))
    .sort(
      (a, b) => (b.updated || b.created || 0) - (a.updated || a.created || 0)
    )
    .map((like) => like.name);

  return {
    isReady: !!lookup,
    total: likes.length,
    names: you ? [you, ...others] : others,
    you,
  };
}
