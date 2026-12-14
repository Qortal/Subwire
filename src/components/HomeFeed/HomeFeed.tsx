import { styled } from '@mui/material/styles';
import { Box, Button, Container, Typography } from '@mui/material';
import { ArrowForward } from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { ContinueReadingSection } from './ContinueReadingSection';
import { DraftsPreviewSection } from './DraftsPreviewSection';
import { LatestPublicationsSection } from './LatestPublicationsSection';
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

interface HomeFeedProps {
  userName: string;
}

/** Home page for signed-in users: what to read and write next */
export const HomeFeed = ({ userName }: HomeFeedProps) => {
  const navigate = useNavigate();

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
            Pick up where you left off, or see what's new.
          </Typography>
          <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
            <ActionButton
              variant="contained"
              endIcon={<ArrowForward />}
              onClick={() => navigate('/write')}
            >
              Start Writing
            </ActionButton>
            <ActionButton
              variant="outlined"
              onClick={() => navigate('/discover')}
            >
              Explore Publications
            </ActionButton>
          </Box>
        </Container>
      </WelcomeHeader>

      <Container
        maxWidth="lg"
        sx={{ py: { xs: 3, sm: 6 }, px: { xs: 2, sm: 3 } }}
      >
        <Box sx={{ maxWidth: 900, mx: 'auto', width: '100%' }}>
          <ContinueReadingSection />
          <DraftsPreviewSection userName={userName} />
          <TrendingSection />
          <LatestPublicationsSection />
        </Box>
      </Container>
    </>
  );
};
