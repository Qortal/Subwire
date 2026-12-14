import { useEffect, useState } from 'react';
import {
  EnumCollisionStrength,
  QortalMetadata,
  QortalSearchParams,
  useGlobal,
  useListReturn,
} from 'qapp-core';

// How long one search of every like is reused before cards search again.
const LIKE_INDEX_MAX_AGE = 5 * 60 * 1000;

type LikeIndex = Map<string, QortalMetadata[]>;

let likeIndex: { loadedAt: number; promise: Promise<LikeIndex> } | null = null;
// The index each like list in qapp-core's list store was last filled from.
const seededFrom = new Map<string, LikeIndex>();

// A like is a DOCUMENT whose identifier is h('like') + h(article identifier),
// so a single prefix search on h('like') finds the likes of every article.
function loadLikeIndex(
  likeHash: string,
  search: (params: QortalSearchParams) => Promise<QortalMetadata[]>
) {
  if (likeIndex && Date.now() - likeIndex.loadedAt < LIKE_INDEX_MAX_AGE) {
    return likeIndex.promise;
  }
  const promise = search({
    service: 'DOCUMENT',
    identifier: likeHash,
    prefix: true,
    limit: 0,
  }).then((results) => {
    const index: LikeIndex = new Map();
    for (const like of results) {
      const likes = index.get(like.identifier);
      if (likes) likes.push(like);
      else index.set(like.identifier, [like]);
    }
    return index;
  });
  const entry = { loadedAt: Date.now(), promise };
  likeIndex = entry;
  promise.catch(() => {
    // Let the next card search again.
    if (likeIndex === entry) likeIndex = null;
  });
  return promise;
}

/**
 * Number of likes on an article, for its card. All cards share one search of
 * every like instead of one search each. The counts go into the same list as
 * the article page's like count, so a like given there shows on the card.
 * Undefined until known.
 */
export function useCardLikeCount(articleIdentifier: string | undefined) {
  const { identifierOperations, lists } = useGlobal();
  const [likeIdentifier, setLikeIdentifier] = useState<string | null>(null);
  const likes = useListReturn(likeIdentifier);

  useEffect(() => {
    setLikeIdentifier(null);
    if (!articleIdentifier || !identifierOperations) return;
    let active = true;

    const load = async () => {
      const [likeHash, articleHash] = await Promise.all([
        identifierOperations.hashString('like', EnumCollisionStrength.HIGH),
        identifierOperations.hashString(
          articleIdentifier,
          EnumCollisionStrength.HIGH
        ),
      ]);
      if (!likeHash || !articleHash) return;
      const index = await loadLikeIndex(
        likeHash,
        lists.fetchResourcesResultsOnly
      );
      const identifier = likeHash + articleHash;
      if (seededFrom.get(identifier) !== index) {
        seededFrom.set(identifier, index);
        lists.addList(identifier, index.get(identifier) ?? []);
      }
      if (active) setLikeIdentifier(identifier);
    };

    load().catch((error) => {
      console.error('Failed to load like counts:', error);
    });
    return () => {
      active = false;
    };
  }, [articleIdentifier, identifierOperations, lists]);

  return likeIdentifier ? likes.length : undefined;
}
