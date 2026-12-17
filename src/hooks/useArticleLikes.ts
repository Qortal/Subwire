import { useCallback, useEffect, useRef, useState } from 'react';
import {
  EnumCollisionStrength,
  showError,
  showSuccess,
  useGlobal,
  useListReturn,
} from 'qapp-core';
import { likeArticle, unlikeArticle } from '../utils/articleQdn';

/**
 * The like identifier of an article: hash('like') + hash(article identifier).
 * Torq builds the same identifier, so this must not change.
 */
export async function buildLikeIdentifier(
  identifierOperations: {
    hashString: (
      value: string,
      strength: EnumCollisionStrength
    ) => Promise<string | null>;
  },
  articleIdentifier: string
): Promise<string | null> {
  const likeHash = await identifierOperations.hashString(
    'like',
    EnumCollisionStrength.HIGH
  );
  const articleHash = await identifierOperations.hashString(
    articleIdentifier,
    EnumCollisionStrength.HIGH
  );
  if (!likeHash || !articleHash) return null;
  return likeHash + articleHash;
}

const sameName = (a?: string | null, b?: string | null) =>
  !!a && !!b && a.toLowerCase() === b.toLowerCase();

export interface ArticleLikes {
  /** Number of likes, including a like or unlike that is still publishing */
  likeCount: number;
  /** Whether the current name likes the article (optimistic while pending) */
  hasLiked: boolean;
  /**
   * Names that like the article, from the same list as the count: the
   * current name first when it likes it (optimistic while pending), then
   * the others, newest like first.
   */
  likerNames: string[];
  /** True until the first lookup has finished */
  isLoading: boolean;
  /** True while a like or unlike is being published */
  isPending: boolean;
  /** Like or unlike the article. Ignored while another one is pending. */
  toggleLike: () => Promise<void>;
}

/**
 * Likes of one article, from a single search for its like identifier.
 * Whether the current name has liked it is worked out from that list by
 * exact name, so a name that merely contains the user's name never counts.
 */
export function useArticleLikes(
  articleIdentifier: string,
  shouldFetch: boolean = true
): ArticleLikes {
  const { identifierOperations, auth, lists } = useGlobal();
  const [likeIdentifier, setLikeIdentifier] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [pending, setPending] = useState<{
    key: string;
    liked: boolean;
  } | null>(null);
  const pendingRef = useRef(false);
  const likes = useListReturn(likeIdentifier);

  useEffect(() => {
    setLikeIdentifier(null);
    if (!shouldFetch || !articleIdentifier || !identifierOperations) {
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);

    const fetchLikes = async () => {
      try {
        const id = await buildLikeIdentifier(
          identifierOperations,
          articleIdentifier
        );
        if (cancelled) return;
        if (!id) {
          console.error('Failed to create like identifier');
          return;
        }
        const res = await lists.fetchResourcesResultsOnly({
          identifier: id,
          service: 'DOCUMENT',
          limit: 0,
        });
        if (cancelled) return;
        lists.addList(id, res);
        setLikeIdentifier(id);
      } catch (error) {
        console.error('Error fetching likes:', error);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    fetchLikes();
    return () => {
      cancelled = true;
    };
  }, [articleIdentifier, shouldFetch, identifierOperations, lists]);

  const userName = auth?.name ?? null;
  const pendingKey = `${articleIdentifier}|${userName ?? ''}`;
  const likedNow = likes.some((like) => sameName(like.name, userName));
  const activePending = pending?.key === pendingKey ? pending : null;
  const hasLiked = activePending ? activePending.liked : likedNow;
  const likeCount = Math.max(
    0,
    likes.length + (hasLiked === likedNow ? 0 : hasLiked ? 1 : -1)
  );

  // Not memoized: qapp-core's useListReturn gives a new array on every
  // render, and the list is short
  const otherLikers = likes
    .filter((like) => !!like.name && !sameName(like.name, userName))
    .sort(
      (a, b) => (b.updated || b.created || 0) - (a.updated || a.created || 0)
    )
    .map((like) => like.name);
  const likerNames =
    hasLiked && userName ? [userName, ...otherLikers] : otherLikers;

  const toggleLike = useCallback(async () => {
    if (pendingRef.current) return;
    if (!userName || !articleIdentifier || !identifierOperations) return;

    const nextLiked = !likedNow;
    pendingRef.current = true;
    setPending({ key: pendingKey, liked: nextLiked });
    try {
      if (nextLiked) {
        await likeArticle(
          articleIdentifier,
          identifierOperations,
          userName,
          lists.addNewResources
        );
        showSuccess('Article liked');
      } else {
        await unlikeArticle(
          articleIdentifier,
          identifierOperations,
          userName,
          lists.deleteResource
        );
        showSuccess('Like removed');
      }
    } catch (error) {
      console.error('Error liking/unliking article:', error);
      showError(
        nextLiked
          ? "Couldn't like this article. Please try again."
          : "Couldn't remove your like. Please try again."
      );
    } finally {
      pendingRef.current = false;
      setPending(null);
    }
  }, [
    userName,
    articleIdentifier,
    identifierOperations,
    likedNow,
    pendingKey,
    lists.addNewResources,
    lists.deleteResource,
  ]);

  return {
    likeCount,
    hasLiked,
    likerNames,
    isLoading,
    isPending: pending !== null,
    toggleLike,
  };
}
