import { useEffect, useState } from 'react';
import { useGlobal } from 'qapp-core';
import { loadArticleLikes } from './useCardLikeCount';
import { useSearchIndex } from './useSearchIndex';
import type { SearchIndexSnapshot } from '../utils/searchIndex';
import type { LikesByPublication } from '../utils/writerLikes';

/**
 * The likes on every publication in the search index, from the one search of
 * every like that the cards share. `likes` is null while the index or the
 * likes load, and when the like search failed (then `isLoading` is false).
 * Doesn't load the index itself: call `ensure` where nothing else does.
 */
export function useIndexLikes() {
  const { identifierOperations, lists } = useGlobal();
  const { snapshot, status, ensure } = useSearchIndex();
  const [loaded, setLoaded] = useState<{
    snapshot: SearchIndexSnapshot;
    likes: LikesByPublication | null;
  } | null>(null);

  useEffect(() => {
    if (!snapshot || !identifierOperations) return;
    let active = true;
    loadArticleLikes(
      snapshot.rows.map((row) => row.identifier),
      { identifierOperations, lists }
    )
      .catch((error) => {
        console.error('Failed to load like counts:', error);
        return null;
      })
      .then((likes) => {
        if (active) setLoaded({ snapshot, likes });
      });
    return () => {
      active = false;
    };
  }, [snapshot, identifierOperations, lists]);

  const current = loaded?.snapshot === snapshot ? loaded : null;
  return {
    snapshot,
    /** The search index's own status: 'error' when it couldn't load. */
    status,
    ensure,
    likes: current?.likes ?? null,
    isLoading: !current,
  };
}
