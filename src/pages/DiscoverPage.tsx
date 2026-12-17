import { Navigate, useLocation } from 'react-router-dom';
import { styled } from '@mui/material/styles';
import { Box, Container, Typography } from '@mui/material';
import { useGlobal } from 'qapp-core';
import { useIsAccountLoading } from '../hooks/useAccountStatus';
import { PageFallback } from '../components/PageFallback';
import { ScrollToTop } from '../components/ScrollToTop';
import { SearchBox } from '../components/search/SearchBox';
import { WritersOnSubWire } from '../components/search/WritersOnSubWire';
import { PublicationsFeed } from '../components/feed/PublicationsFeed';
import { PUBLICATIONS_STATE } from '../utils/homeLinks';

const PageHeader = styled(Box)(({ theme }) => ({
  backgroundColor: theme.palette.background.paper,
  padding: theme.spacing(6, 0, 4),
  borderBottom: `1px solid ${theme.palette.divider}`,
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(3, 0, 2),
  },
}));

/**
 * Every publication, for readers without a name. With a name, Home has the
 * same list (and the same search and writers), so links here open it there.
 */
export const DiscoverPage = () => {
  const { auth } = useGlobal();
  const isAccountLoading = useIsAccountLoading();
  const location = useLocation();

  // Wait for the account, so readers with a name don't see this page first
  if (isAccountLoading) return <PageFallback />;

  if (auth?.name) {
    return (
      <Navigate
        to={{ pathname: '/', search: location.search }}
        state={PUBLICATIONS_STATE}
        replace
      />
    );
  }

  return (
    <>
      <PageHeader>
        <Container maxWidth="lg" sx={{ px: { xs: 2, sm: 3 } }}>
          <Typography
            variant="h3"
            component="h1"
            fontWeight={700}
            gutterBottom
            sx={{
              fontSize: { xs: '2rem', sm: '2.5rem', md: '3rem' },
              mb: { xs: 2, sm: '0.35em' },
            }}
          >
            Discover Publications
          </Typography>
          <Typography
            variant="h6"
            color="text.secondary"
            sx={{
              mb: 4,
              fontSize: { xs: '1rem', sm: '1.25rem' },
              display: { xs: 'none', sm: 'block' },
            }}
          >
            Find publications and writers that inspire you
          </Typography>

          <SearchBox variant="hero" />
          <WritersOnSubWire sx={{ mt: 2.5 }} />
        </Container>
      </PageHeader>

      <Container
        maxWidth="lg"
        sx={{ py: { xs: 3, sm: 6 }, px: { xs: 2, sm: 3 } }}
      >
        <Box sx={{ maxWidth: 900, mx: 'auto', width: '100%' }}>
          <PublicationsFeed />
        </Box>
      </Container>
      <ScrollToTop />
    </>
  );
};
