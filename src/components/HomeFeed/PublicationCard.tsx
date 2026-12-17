import { ReactNode, RefObject } from 'react';
import { Box, CardActionArea, Skeleton, Typography } from '@mui/material';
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
import { CoverWindow, HomeCard } from './CoverCard';
import { PANEL_INSET, coverTagSx, windowPanelSx } from './coverWindowSx';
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

/** Trending's rank, on the card's cover */
export const RankBadge = ({ rank }: { rank: number }) => (
  // The list's order already tells the rank to screen readers
  <Box aria-hidden sx={coverTagSx}>
    #{rank}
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
        left: PANEL_INSET + CARD_PADDING,
        bottom: PANEL_INSET + CARD_PADDING,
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
  /** The cover at the top; null or undefined shows a colour */
  coverSrc?: string | null;
  /** The cover is a small stand-in, shown blurred */
  coverSoft?: boolean;
  /** Small labels on the cover's top left, e.g. Trending's rank */
  coverTags?: ReactNode;
  /** The top line of the words: the kind and a time */
  meta: ReactNode;
  title: string;
  subtitle?: string;
  /** The publisher, shown with their avatar; a draft has none */
  name?: string;
  onOpen: () => void;
  /** At the card's foot, inside its button, e.g. the reading progress */
  footer?: ReactNode;
  /**
   * CardCounts, when there are any. They sit over the card's foot, outside
   * its button, as buttons of their own can't be inside it.
   */
  counts?: ReactNode;
  /** A control in the top right corner, on the cover (see coverControlSx) */
  corner?: ReactNode;
}

/**
 * The publication card of Trending, Continue reading and the drafts, like a
 * small window of the publication's page: its cover on top, and the kind and
 * age, title, subtitle (or the first line) and publisher on a panel below,
 * with the counts.
 */
export const PublicationCard = ({
  cardRef,
  coverSrc,
  coverSoft,
  coverTags,
  meta,
  title,
  subtitle,
  name,
  onOpen,
  footer,
  counts,
  corner,
}: PublicationCardProps) => (
  <HomeCard
    ref={cardRef}
    elevation={0}
    sx={{
      minHeight: CARD_HEIGHT,
      display: 'flex',
      flexDirection: 'column',
      borderRadius: '16px',
      // The page's own colour around the panel, as on the publication's page
      bgcolor: 'background.default',
      transition:
        'transform 0.3s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.3s ease, border-color 0.2s ease',
      '&:hover, &:has(:focus-visible)': {
        transform: 'translateY(-4px)',
        boxShadow: (theme) =>
          theme.palette.mode === 'light'
            ? '0 14px 28px rgba(0, 0, 0, 0.12)'
            : '0 14px 28px rgba(0, 0, 0, 0.55)',
      },
      '@media (prefers-reduced-motion: reduce)': {
        '&:hover, &:has(:focus-visible)': { transform: 'none' },
      },
    }}
  >
    <CardActionArea onClick={onOpen} sx={{ ...cardActionSx, flex: 1, p: 0 }}>
      <CoverWindow src={coverSrc} soft={coverSoft}>
        {coverTags && (
          <Box
            sx={{
              position: 'absolute',
              top: 10,
              left: 10,
              display: 'flex',
              gap: 0.75,
            }}
          >
            {coverTags}
          </Box>
        )}
      </CoverWindow>
      <Box
        className="home-card-panel"
        sx={(theme) => ({
          ...windowPanelSx(theme),
          p: `${CARD_PADDING}px`,
          pt: 1.5,
          gap: 0.75,
        })}
      >
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            minWidth: 0,
            minHeight: 20,
          }}
        >
          {meta}
        </Box>
        <Typography
          variant="subtitle1"
          component="h3"
          fontWeight={700}
          className="home-card-title"
          sx={{
            lineHeight: 1.35,
            transition: 'color 0.2s ease',
            ...clampLines(2),
          }}
        >
          {title}
        </Typography>
        {subtitle && (
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ lineHeight: 1.45, ...clampLines(2) }}
          >
            {subtitle}
          </Typography>
        )}
        {name && <PublisherLine name={name} />}
        {footer && <Box sx={{ mt: 'auto', pt: 0.5 }}>{footer}</Box>}
        {counts && (
          // Keeps the counts' place: they sit over it
          <Box
            aria-hidden
            sx={{ mt: 'auto', pt: 0.5, height: COUNTS_HEIGHT }}
          />
        )}
      </Box>
    </CardActionArea>
    {counts}
    {corner}
  </HomeCard>
);
