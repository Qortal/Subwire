import { RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { styled } from '@mui/material/styles';
import { Box, Button, Container, Typography } from '@mui/material';
import { ArrowForward } from '@mui/icons-material';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { PUBLICATIONS_STATE, wantsPublications } from '../../utils/homeLinks';
import { ScrollToTop } from '../ScrollToTop';
import { SearchBox } from '../search/SearchBox';
import { WritersOnSubWire } from '../search/WritersOnSubWire';
import { PublicationsFeed } from '../feed/PublicationsFeed';
import { ContinueReadingSection } from './ContinueReadingSection';
import { DraftsPreviewSection } from './DraftsPreviewSection';
import { TrendingSection } from './TrendingSection';

const WelcomeHeader = styled(Box)(({ theme }) => ({
  backgroundColor: theme.palette.background.paper,
  padding: theme.spacing(6, 0, 4),
  borderBottom: `1px solid ${theme.palette.divider}`,
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(4, 0, 3),
  },
}));

const ActionButton = styled(Button)(({ theme }) => ({
  padding: theme.spacing(1, 3),
  fontWeight: 600,
  borderRadius: 12,
  textTransform: 'none',
}));

/**
 * Scrolls to the publications when a link asked for them (Explore, See all
 * or an old Discover link), and moves focus to their heading.
 */
function useScrollToPublications(
  headingRef: RefObject<HTMLHeadingElement | null>
) {
  const location = useLocation();
  const navigationType = useNavigationType();
  const isAsked = wantsPublications(location.state);
  // The navigation that opened Home: it jumps to the list, while a link on
  // Home itself scrolls there, so the reader sees where the list is
  const [arrivalKey] = useState(location.key);
  const isArrival = location.key === arrivalKey;

  useEffect(() => {
    // Back and Forward return to where the reader was
    if (!isAsked || navigationType === 'POP') return;
    // After the app has put a new page at its top
    const frame = requestAnimationFrame(() => {
      const heading = headingRef.current;
      if (!heading) return;
      const reduceMotion = window.matchMedia?.(
        '(prefers-reduced-motion: reduce)'
      ).matches;
      heading.scrollIntoView({
        block: 'start',
        behavior: isArrival || reduceMotion ? 'auto' : 'smooth',
      });
      heading.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [location.key, isAsked, navigationType, isArrival, headingRef]);
}

interface HomeFeedProps {
  userName: string;
}

/**
 * Home for readers with a name: what to read and write next, and every
 * publication below, with search and the writers to find more.
 */
export const HomeFeed = ({ userName }: HomeFeedProps) => {
  const navigate = useNavigate();
  const publicationsRef = useRef<HTMLHeadingElement>(null);
  useScrollToPublications(publicationsRef);

  // The same public publications as Trending, in the same order. It changes
  // the list on this page, as its tabs do, so it adds no history entry: Back
  // would stay where the list is
  const seeAllTrending = useCallback(
    () =>
      navigate('/?tab=public&sort=trending', {
        state: PUBLICATIONS_STATE,
        replace: true,
      }),
    [navigate]
  );

  return (
    <>
      <WelcomeHeader>
        <Container maxWidth="lg" sx={{ px: { xs: 2, sm: 3 } }}>
          <Typography
            variant="h3"
            component="h1"
            fontWeight={700}
            gutterBottom
            sx={{
              fontSize: { xs: '1.75rem', sm: '2.25rem', md: '2.75rem' },
              wordBreak: 'break-word',
            }}
          >
            Welcome back, {userName}
          </Typography>
          <Typography
            variant="h6"
            color="text.secondary"
            sx={{ mb: 3, fontSize: { xs: '1rem', sm: '1.25rem' } }}
          >
            Pick up where you left off, or find something new to read.
          </Typography>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 1.5,
            }}
          >
            <Box sx={{ flex: '1 1 320px', maxWidth: 640, minWidth: 0 }}>
              <SearchBox variant="hero" />
            </Box>
            <ActionButton
              variant="contained"
              endIcon={<ArrowForward />}
              onClick={() => navigate('/write')}
              // As tall as the search field beside it
              sx={{ height: 56, flexShrink: 0 }}
            >
              Start Writing
            </ActionButton>
          </Box>
          <WritersOnSubWire sx={{ mt: 2.5 }} />
        </Container>
      </WelcomeHeader>

      <Container
        maxWidth="lg"
        sx={{ py: { xs: 3, sm: 6 }, px: { xs: 2, sm: 3 } }}
      >
        <Box sx={{ maxWidth: 900, mx: 'auto', width: '100%' }}>
          <ContinueReadingSection />
          <DraftsPreviewSection userName={userName} />
          <TrendingSection onSeeAll={seeAllTrending} />
          <PublicationsFeed headingRef={publicationsRef} />
        </Box>
      </Container>
      <ScrollToTop />
    </>
  );
};
