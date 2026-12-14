import { ReactNode, useMemo, useRef } from 'react';
import {
  Box,
  Button,
  Collapse,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { useLocation, useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { articlePath } from '../../utils/articlePath';
import {
  RankedPublication,
  usePublicationWindow,
  usePublicSources,
} from '../../hooks/usePublicationWindow';
import { useHiddenPublishers } from '../../hooks/useHiddenPublishers';
import { capPerAuthor, rankTrending } from '../../utils/engagementRank';
import { HomeSection } from './HomeSection';
import { CoverBackdrop } from './CoverCard';
import { cardRowSx } from './cardGrid';
import {
  ArticleCover,
  CardCounts,
  CardSkeleton,
  MetaText,
  PublicationCard,
  RankBadge,
} from './PublicationCard';
import { kindLabel, useCardCounts, useKeptThumb } from './cardData';

const TrendingCard = ({
  publication,
  rank,
}: {
  publication: RankedPublication;
  rank: number;
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const cardRef = useRef<HTMLDivElement>(null);
  const { item, kind, group } = publication;
  // Live counts, so a like or comment given since the list was ranked shows
  const counts = useCardCounts(item, group, publication);
  const thumb = useKeptThumb(item);
  const title = item.metadata?.title?.trim() || 'Untitled';

  return (
    <PublicationCard
      cardRef={cardRef}
      backdrop={
        thumb ? (
          <CoverBackdrop src={thumb} />
        ) : (
          thumb === null && <ArticleCover item={item} cardRef={cardRef} />
        )
      }
      meta={
        <>
          <RankBadge rank={rank} />
          <MetaText>
            {kindLabel(kind)} ·{' '}
            {formatDistanceToNow(item.created, { addSuffix: true })}
          </MetaText>
        </>
      }
      title={title}
      name={item.name}
      onOpen={() =>
        navigate(articlePath(item.name, item.identifier), {
          state: { from: location.pathname + location.search },
        })
      }
      counts={
        counts.hasCounts ? <CardCounts item={item} counts={counts} /> : null
      }
    />
  );
};

interface TrendingSectionProps {
  /** How many to show, at most two per author */
  limit?: number;
  /** Leave the section out if it can't load, instead of offering Retry */
  quietOnError?: boolean;
  /** Wraps the section when it shows, e.g. in the page's layout */
  frame?: (section: ReactNode) => ReactNode;
  /** See all; by default it opens Discover in the Trending order */
  onSeeAll?: () => void;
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
  onSeeAll,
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
      onAction={
        onSeeAll ?? (() => navigate('/discover?tab=public&sort=trending'))
      }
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
          sx={cardRowSx}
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
                  <CardSkeleton />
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
