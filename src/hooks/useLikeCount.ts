import { useArticleLikes } from './useArticleLikes';

/**
 * Hook to fetch and track like count for a specific article
 * @param articleIdentifier - The identifier of the article
 * @param shouldFetch - Whether to fetch the count (for lazy loading)
 * @returns The count of likes for the article
 */
export function useLikeCount(
  articleIdentifier: string,
  shouldFetch: boolean = true
): number {
  return useArticleLikes(articleIdentifier, shouldFetch).likeCount;
}
