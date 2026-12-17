import { RefObject, useEffect, useState } from 'react';
import {
  getArticleExcerpt,
  useArticleCover,
} from '../../hooks/useArticleCover';
import { QortalMetadata } from 'qapp-core';
import { useCardLikeCount } from '../../hooks/useCardLikeCount';
import { useCommentCount } from '../../hooks/useCommentCount';
import {
  coverThumbKey,
  getCoverThumb,
  loadCoverThumb,
  rememberCoverFromArticle,
} from '../../utils/coverThumbCache';
import type { PubKind } from '../../utils/searchIndex';

/** "Essay" or "Episode", as the cards name a publication's kind */
export const kindLabel = (kind: PubKind | null | undefined) =>
  kind === 'episode' ? 'Episode' : 'Essay';

/**
 * The small cover thumbnail kept for cards and search, which is enough for a
 * blurred backdrop: null when there is none yet. Looked up once, so one made
 * while the card shows doesn't swap its cover.
 */
export function useKeptThumb(item: QortalMetadata) {
  const key = coverThumbKey(item);
  const [found, setFound] = useState<
    { key: string; thumb: string | null } | undefined
  >(() => {
    const thumb = getCoverThumb(key);
    return thumb ? { key, thumb } : undefined;
  });
  const isFound = found?.key === key;

  useEffect(() => {
    if (isFound) return;
    let active = true;
    loadCoverThumb(key).then((thumb) => {
      if (active) setFound({ key, thumb: thumb ?? null });
    });
    return () => {
      active = false;
    };
  }, [key, isFound]);

  return found?.key === key ? found.thumb : undefined;
}

export interface CardCountsState {
  likeCount: number;
  /** 0 where comments are off */
  commentCount: number;
  /** The article as its comments know it; null for subscribers' posts */
  commented: QortalMetadata | null;
  hasCounts: boolean;
}

/**
 * A card's like and comment counts, from the searches every card shares, so
 * a like or comment given since shows here too. `known` stands in until
 * they arrive, e.g. the counts a list was ranked by.
 */
export function useCardCounts(
  item: QortalMetadata,
  group: boolean,
  known?: { likeCount: number; commentCount: number }
): CardCountsState {
  // Subscribers' posts have no comments: COMMENT is public
  const commented = group ? null : item;
  const likeCount = useCardLikeCount(item.identifier) ?? known?.likeCount ?? 0;
  const commentCount = useCommentCount(commented) ?? known?.commentCount ?? 0;
  const shownComments = commented ? commentCount : 0;
  return {
    likeCount,
    commentCount: shownComments,
    commented,
    hasCounts: likeCount > 0 || shownComments > 0,
  };
}

/**
 * A publication's cover for its card: the kept 96px thumb at once, blurred,
 * then the cover from the article itself (at most 400px wide) once the card
 * nears the screen. Fetching the article leaves a thumb for later visits,
 * cards and search.
 */
export function usePublicationCover(
  item: QortalMetadata,
  cardRef: RefObject<HTMLDivElement | null>
): { src: string | null; soft: boolean; excerpt: string } {
  const thumb = useKeptThumb(item);
  const cover = useArticleCover(item.name, item.identifier, cardRef, item.size);
  useEffect(() => {
    if (cover) rememberCoverFromArticle(item, { coverImage: { src: cover } });
  }, [cover, item]);
  // Read after the cover, so a card renders again when its article arrives
  const excerpt = getArticleExcerpt(item.name, item.identifier);
  if (cover) return { src: cover, soft: false, excerpt };
  return { src: thumb ?? null, soft: !!thumb, excerpt };
}
