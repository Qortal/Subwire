import {
  ReactNode,
  RefObject,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Box,
  Button,
  CardActionArea,
  Collapse,
  Skeleton,
  Typography,
  useMediaQuery,
} from '@mui/material';
import {
  ChatBubbleOutline as CommentsIcon,
  FavoriteBorder as LikesIcon,
} from '@mui/icons-material';
import { alpha } from '@mui/material/styles';
import { useLocation, useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { QortalMetadata, useGlobal } from 'qapp-core';
import { LazyAvatar } from '../LazyAvatar';
import { EngagementPreview } from '../engagement/EngagementPreview';
import { LikersPreview } from '../engagement/LikersPreview';
import { CommentsPreview } from '../engagement/CommentsPreview';
import { avatarUrl } from '../../utils/avatarUrl';
import { articlePath } from '../../utils/articlePath';
import { warmLikeIdentifier } from '../../hooks/useCardLikers';
import { warmThreadKey } from '../../hooks/useCommentPreview';
import {
  RankedPublication,
  usePublicationWindow,
  usePublicSources,
} from '../../hooks/usePublicationWindow';
import { useArticleCover } from '../../hooks/useArticleCover';
import { useCardLikeCount } from '../../hooks/useCardLikeCount';
import { useCommentCount } from '../../hooks/useCommentCount';
import { useHiddenPublishers } from '../../hooks/useHiddenPublishers';
import { capPerAuthor, rankTrending } from '../../utils/engagementRank';
import {
  coverThumbKey,
  getCoverThumb,
  loadCoverThumb,
  rememberCoverFromArticle,
} from '../../utils/coverThumbCache';
import { HomeSection } from './HomeSection';
import { CoverBackdrop, HomeCard } from './CoverCard';
import { cardActionSx } from './cardActionSx';

const clampLines = (lines: number) => ({
  display: '-webkit-box',
  WebkitLineClamp: lines,
  WebkitBoxOrient: 'vertical' as const,
  overflow: 'hidden',
  wordBreak: 'break-word' as const,
});

// A grid from small screens up; below that one row that scrolls sideways,
// with the next card peeking in, so the section stays short
const listSx = {
  listStyle: 'none',
  m: 0,
  p: 0,
  display: 'grid',
  gap: 2,
  gridTemplateColumns: { sm: 'repeat(auto-fill, minmax(240px, 1fr))' },
  gridAutoFlow: { xs: 'column', sm: 'row' },
  gridAutoColumns: { xs: 'min(78%, 300px)', sm: 'auto' },
  overflowX: { xs: 'auto', sm: 'visible' },
  scrollSnapType: { xs: 'x mandatory', sm: 'none' },
  scrollPaddingInline: 16,
  // Room for the cards' hover lift and focus ring inside the scroller
  py: { xs: 0.5, sm: 0 },
  my: { xs: -0.5, sm: 0 },
  px: { xs: 2, sm: 0 },
  mx: { xs: -2, sm: 0 },
  '& > li': { scrollSnapAlign: 'start', minWidth: 0 },
  // Touch screens swipe the row, so its scrollbar is only clutter there
  '@media (hover: none)': {
    scrollbarWidth: 'none',
    '&::-webkit-scrollbar': { display: 'none' },
  },
} as const;

// Every card is as tall as one with a two-line title, and so are the
// placeholders, so nothing below moves when the cards arrive
const CARD_HEIGHT = 160;

// The counts' row: its height, and its distance from the card's edges
const COUNTS_HEIGHT = 20;
const CARD_PADDING = 16;

/**
 * The small cover thumbnail kept for cards and search, which is enough for a
 * blurred backdrop: null when there is none yet. Looked up once, so one made
 * while the card shows doesn't swap its cover.
 */
function useKeptThumb(item: QortalMetadata) {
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

/**
 * The cover from the article itself, when no thumbnail was kept. It leaves
 * one, so later visits, cards and search don't download the article for it.
 */
const ArticleCover = ({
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

const TrendingCard = ({
  publication,
  rank,
}: {
  publication: RankedPublication;
  rank: number;
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { identifierOperations } = useGlobal();
  const cardRef = useRef<HTMLDivElement>(null);
  const { item, kind, group } = publication;
  // Group articles have no comments: COMMENT is public
  const commented = group ? null : item;
  // The counts the cards show, so a like or comment given since the list was
  // ranked shows here too. They come from the same searches.
  const likeCount = useCardLikeCount(item.identifier) ?? publication.likeCount;
  const commentCount = useCommentCount(commented) ?? publication.commentCount;
  const showsComments = !!commented && commentCount > 0;
  const hasCounts = likeCount > 0 || showsComments;
  const thumb = useKeptThumb(item);
  const title = item.metadata?.title?.trim() || 'Untitled';
  const path = articlePath(item.name, item.identifier);

  return (
    <HomeCard ref={cardRef} elevation={0} sx={{ minHeight: CARD_HEIGHT }}>
      {thumb ? (
        <CoverBackdrop src={thumb} />
      ) : (
        thumb === null && <ArticleCover item={item} cardRef={cardRef} />
      )}
      <CardActionArea
        onClick={() => navigate(path, { state: { from: '/' } })}
        sx={{ ...cardActionSx, p: `${CARD_PADDING}px`, gap: 0.75 }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          {/* The list's order already tells the rank to screen readers */}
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
                palette.mode === 'dark'
                  ? palette.primary.light
                  : palette.primary.dark,
              fontSize: 13,
              fontWeight: 700,
              flexShrink: 0,
            })}
          >
            {rank}
          </Box>
          <Typography variant="caption" color="text.secondary" noWrap>
            {kind === 'episode' ? 'Episode' : 'Essay'} ·{' '}
            {formatDistanceToNow(item.created, { addSuffix: true })}
          </Typography>
        </Box>
        <Typography
          variant="subtitle1"
          component="h3"
          fontWeight={700}
          sx={{ lineHeight: 1.35, ...clampLines(2) }}
        >
          {title}
        </Typography>
        <Box
          sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}
        >
          {/* The name beside it says whose it is */}
          <LazyAvatar
            src={avatarUrl(item.name)}
            alt=""
            aria-hidden
            sx={{ width: 22, height: 22, fontSize: 12, flexShrink: 0 }}
          >
            {item.name.charAt(0).toUpperCase()}
          </LazyAvatar>
          <Typography variant="body2" color="text.secondary" noWrap>
            by {item.name}
          </Typography>
        </Box>
        {hasCounts && (
          // Keeps the counts' place: they sit over it, outside this button,
          // as buttons of their own can't be inside it
          <Box
            aria-hidden
            sx={{ mt: 'auto', pt: 0.5, height: COUNTS_HEIGHT }}
          />
        )}
      </CardActionArea>
      {hasCounts && (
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
          {commented && showsComments && (
            <EngagementPreview
              label={`${commentCount} ${commentCount === 1 ? 'comment' : 'comments'}, show who commented`}
              width={320}
              onWarm={() => warmThreadKey(commented)}
              // A click opens the article at its comments, as on other cards
              onMouseClick={() =>
                navigate(path, {
                  state: { from: location.pathname, scrollTo: 'comments' },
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
      )}
    </HomeCard>
  );
};

interface TrendingSectionProps {
  /** How many to show, at most two per author */
  limit?: number;
  /** Leave the section out if it can't load, instead of offering Retry */
  quietOnError?: boolean;
  /** Wraps the section when it shows, e.g. in the page's layout */
  frame?: (section: ReactNode) => ReactNode;
}

/**
 * The public publications readers like and discuss most right now. Loads
 * once the page is idle, so it never holds up the rest of the page, and
 * shares its searches with Discover's Trending order. Leaves itself out
 * when nothing is trending.
 */
export const TrendingSection = ({
  limit = 6,
  quietOnError = false,
  frame = (section) => section,
}: TrendingSectionProps) => {
  const navigate = useNavigate();
  const { isHidden } = useHiddenPublishers();
  const sources = usePublicSources();
  const {
    status,
    window: loaded,
    retry,
  } = usePublicationWindow(sources, { defer: true });

  const trending = useMemo(() => {
    if (!loaded) return null;
    const { items, days } = rankTrending(
      loaded.publications.filter((publication) => !isHidden(publication.name)),
      loaded.loadedAt
    );
    return { items: capPerAuthor(items).slice(0, limit), days };
  }, [loaded, isHidden, limit]);

  const shown = trending?.items.length ? trending.items : null;
  // Left out when nothing trends; it keeps its placeholders while it closes
  const isClosed =
    (!!trending && !shown) || (status === 'error' && quietOnError);
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const rootRef = useRef<HTMLDivElement>(null);
  const retryHere = () => {
    retry();
    // Retry goes while it loads, so focus would fall back to the page
    requestAnimationFrame(() =>
      rootRef.current?.querySelector<HTMLElement>('h2[tabindex="-1"]')?.focus()
    );
  };

  const section = (
    <HomeSection
      title="Trending"
      subtitle={
        trending
          ? `Most liked and discussed from the last ${trending.days} days`
          : 'Most liked and discussed lately'
      }
      actionLabel="See all"
      // The same public publications as here, in the same order
      onAction={() => navigate('/discover?tab=public&sort=trending')}
    >
      {status === 'error' && !quietOnError ? (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexWrap: 'wrap',
            gap: 1.5,
            py: 3,
            px: 2,
            border: 1,
            borderColor: 'divider',
            borderRadius: 3,
            bgcolor: 'background.paper',
          }}
        >
          <Typography variant="body2" color="text.secondary">
            Couldn't load what's trending.
          </Typography>
          <Button
            size="small"
            variant="outlined"
            onClick={retryHere}
            sx={{ textTransform: 'none', fontWeight: 600 }}
          >
            Retry
          </Button>
        </Box>
      ) : (
        <Box
          component="ol"
          role="list"
          aria-busy={!shown}
          aria-label={
            shown ? 'Trending publications' : 'Loading trending publications'
          }
          sx={listSx}
        >
          {shown
            ? shown.map((publication, index) => (
                <li key={`${publication.name}/${publication.identifier}`}>
                  <TrendingCard publication={publication} rank={index + 1} />
                </li>
              ))
            : // As many as usually show, so the page doesn't shift
              Array.from({ length: limit }, (_, index) => (
                <li key={index} aria-hidden>
                  <Skeleton
                    variant="rounded"
                    height={CARD_HEIGHT}
                    sx={{ borderRadius: '12px' }}
                  />
                </li>
              ))}
        </Box>
      )}
    </HomeSection>
  );

  return (
    // Closes smoothly instead of the page below jumping up
    <Collapse
      ref={rootRef}
      in={!isClosed}
      appear={false}
      unmountOnExit
      timeout={reduceMotion ? 0 : 'auto'}
    >
      {frame(section)}
    </Collapse>
  );
};
