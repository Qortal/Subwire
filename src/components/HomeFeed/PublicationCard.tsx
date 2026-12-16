import { ReactNode, RefObject, useEffect } from 'react';
import { Box, CardActionArea, Skeleton, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import {
  ChatBubbleOutline as CommentsIcon,
  FavoriteBorder as LikesIcon,
} from '@mui/icons-material';
import { useLocation, useNavigate } from 'react-router-dom';
import { QortalMetadata, useGlobal } from 'qapp-core';
import { LazyAvatar } from '../LazyAvatar';
import { EngagementPreview } from '../engagement/EngagementPreview';
import { LikersPreview } from '../engagement/LikersPreview';
import { CommentsPreview } from '../engagement/CommentsPreview';
import { avatarUrl } from '../../utils/avatarUrl';
import { articlePath } from '../../utils/articlePath';
import { warmLikeIdentifier } from '../../hooks/useCardLikers';
import { warmThreadKey } from '../../hooks/useCommentPreview';
import { useArticleCover } from '../../hooks/useArticleCover';
import { rememberCoverFromArticle } from '../../utils/coverThumbCache';
import { CoverBackdrop, HomeCard } from './CoverCard';
import { cardActionSx } from './cardActionSx';
import type { CardCountsState } from './cardData';
import { CARD_HEIGHT } from './cardGrid';

// The counts' row: its height, and its distance from the card's edges
const COUNTS_HEIGHT = 20;
const CARD_PADDING = 16;

const clampLines = (lines: number) => ({
  display: '-webkit-box',
  WebkitLineClamp: lines,
  WebkitBoxOrient: 'vertical' as const,
  overflow: 'hidden',
  wordBreak: 'break-word' as const,
});

/** The small grey text of a card's top line */
export const MetaText = ({ children }: { children: ReactNode }) => (
  <Typography variant="caption" color="text.secondary" noWrap>
    {children}
  </Typography>
);

/** A soft round badge before the top line, e.g. Trending's rank */
export const RankBadge = ({ rank }: { rank: number }) => (
  // The list's order already tells the rank to screen readers
  <Box
    aria-hidden
    sx={({ palette }) => ({
      minWidth: 24,
      height: 24,
      px: 0.75,
      borderRadius: 12,
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      // A soft badge whose number keeps 5:1 contrast in both themes
      bgcolor: alpha(palette.primary.main, 0.16),
      color:
        palette.mode === 'dark' ? palette.primary.light : palette.primary.dark,
      fontSize: 13,
      fontWeight: 700,
      flexShrink: 0,
    })}
  >
    {rank}
  </Box>
);

/** The publisher, with their avatar */
const PublisherLine = ({ name }: { name: string }) => (
  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
    {/* The name beside it says whose it is */}
    <LazyAvatar
      src={avatarUrl(name)}
      alt=""
      aria-hidden
      sx={{ width: 22, height: 22, fontSize: 12, flexShrink: 0 }}
    >
      {name.charAt(0).toUpperCase()}
    </LazyAvatar>
    <Typography variant="body2" color="text.secondary" noWrap>
      by {name}
    </Typography>
  </Box>
);

/**
 * The cover from the article itself, when no thumbnail was kept. It leaves
 * one, so later visits, cards and search don't download the article for it.
 */
export const ArticleCover = ({
  item,
  cardRef,
}: {
  item: QortalMetadata;
  cardRef: RefObject<HTMLDivElement | null>;
}) => {
  const cover = useArticleCover(item.name, item.identifier, cardRef, item.size);
  useEffect(() => {
    if (cover) rememberCoverFromArticle(item, { coverImage: { src: cover } });
  }, [cover, item]);
  return cover ? <CoverBackdrop src={cover} /> : null;
};

/**
 * The counts over a card's foot. Each opens a preview of who liked or
 * commented, on hover, on a tap or with the keyboard.
 */
export const CardCounts = ({
  item,
  counts,
}: {
  item: QortalMetadata;
  counts: CardCountsState;
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { identifierOperations } = useGlobal();
  const { likeCount, commentCount, commented } = counts;

  return (
    <Box
      sx={{
        position: 'absolute',
        left: CARD_PADDING,
        bottom: CARD_PADDING,
        zIndex: 2,
        display: 'flex',
        alignItems: 'center',
        gap: 2,
        height: COUNTS_HEIGHT,
        color: 'text.secondary',
        fontSize: 14,
        '& svg': { fontSize: 16 },
        // A click beside the counts still opens the article
        pointerEvents: 'none',
        '& > *': { pointerEvents: 'auto' },
      }}
    >
      {likeCount > 0 && (
        <EngagementPreview
          label={`${likeCount} ${likeCount === 1 ? 'like' : 'likes'}, show who liked`}
          width={280}
          onWarm={() =>
            warmLikeIdentifier(identifierOperations, item.identifier)
          }
          renderContent={(titleId) => (
            <LikersPreview
              articleIdentifier={item.identifier}
              titleId={titleId}
            />
          )}
        >
          <LikesIcon />
          {likeCount}
        </EngagementPreview>
      )}
      {commented && commentCount > 0 && (
        <EngagementPreview
          label={`${commentCount} ${commentCount === 1 ? 'comment' : 'comments'}, show who commented`}
          width={320}
          onWarm={() => warmThreadKey(commented)}
          // A click opens the article at its comments, as on other cards
          onMouseClick={() =>
            navigate(articlePath(item.name, item.identifier), {
              state: {
                from: location.pathname + location.search,
                scrollTo: 'comments',
              },
            })
          }
          renderContent={(titleId) => (
            <CommentsPreview
              article={commented}
              count={commentCount}
              titleId={titleId}
            />
          )}
        >
          <CommentsIcon />
          {commentCount}
        </EngagementPreview>
      )}
    </Box>
  );
};

/** Where a card's placeholder stands while it loads */
export const CardSkeleton = () => (
  <Skeleton
    variant="rounded"
    height={CARD_HEIGHT}
    sx={{ borderRadius: '12px' }}
  />
);

interface PublicationCardProps {
  cardRef?: RefObject<HTMLDivElement | null>;
  /** The blurred cover behind the card, or what loads it */
  backdrop?: ReactNode;
  /** The top line: a badge, the kind and a time */
  meta: ReactNode;
  title: string;
  /** The publisher, shown with their avatar */
  name: string;
  onOpen: () => void;
  /** At the card's foot, inside its button, e.g. the reading progress */
  footer?: ReactNode;
  /**
   * CardCounts, when there are any. They sit over the card's foot, outside
   * its button, as buttons of their own can't be inside it.
   */
  counts?: ReactNode;
  /** A control in the top right corner (see cardCornerRevealSx) */
  corner?: ReactNode;
}

/**
 * The compact publication card of Trending and Continue reading: a blurred
 * cover, the kind and age, the title, the publisher with their avatar, and
 * the counts.
 */
export const PublicationCard = ({
  cardRef,
  backdrop,
  meta,
  title,
  name,
  onOpen,
  footer,
  counts,
  corner,
}: PublicationCardProps) => (
  <HomeCard ref={cardRef} elevation={0} sx={{ minHeight: CARD_HEIGHT }}>
    {backdrop}
    <CardActionArea
      onClick={onOpen}
      sx={{ ...cardActionSx, p: `${CARD_PADDING}px`, gap: 0.75 }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          minWidth: 0,
          minHeight: 24,
          // Clear of the corner control
          pr: corner ? 4 : 0,
        }}
      >
        {meta}
      </Box>
      <Typography
        variant="subtitle1"
        component="h3"
        fontWeight={700}
        sx={{ lineHeight: 1.35, ...clampLines(2) }}
      >
        {title}
      </Typography>
      <PublisherLine name={name} />
      {footer && <Box sx={{ mt: 'auto', pt: 0.5 }}>{footer}</Box>}
      {counts && (
        // Keeps the counts' place: they sit over it
        <Box aria-hidden sx={{ mt: 'auto', pt: 0.5, height: COUNTS_HEIGHT }} />
      )}
    </CardActionArea>
    {counts}
    {corner}
  </HomeCard>
);
