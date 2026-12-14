import { useCallback } from 'react';
import { Box, Container, Skeleton } from '@mui/material';
import { styled } from '@mui/material/styles';
import { useSlowLoad } from '../hooks/useSlowLoad';
import { LoadRetryNotice } from './LoadRetryNotice';

// Mirrors ArticlePage's hero, so the page doesn't jump when the article arrives
const SkeletonHero = styled(Box)(({ theme }) => ({
  minHeight: 400,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background:
    theme.palette.mode === 'light'
      ? 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)'
      : 'linear-gradient(135deg, #4c5fd7 0%, #5a3a7e 100%)',
  paddingTop: theme.spacing(8),
  paddingBottom: theme.spacing(8),
}));

const SkeletonHeroContent = styled(Box)({
  width: '100%',
  maxWidth: 800,
  margin: '0 auto',
  padding: '0 24px',
});

const SkeletonContentSection = styled(Box)(({ theme }) => ({
  marginTop: theme.spacing(-6),
  position: 'relative',
  zIndex: 2,
}));

const SkeletonContentContainer = styled(Container)(({ theme }) => ({
  backgroundColor: theme.palette.background.paper,
  borderRadius: '24px 24px 0 0',
  minHeight: '60vh',
  paddingTop: theme.spacing(4),
  paddingBottom: theme.spacing(8),
  boxShadow:
    theme.palette.mode === 'light'
      ? '0 -4px 24px rgba(0, 0, 0, 0.08)'
      : '0 -4px 24px rgba(0, 0, 0, 0.4)',
}));

// Light bars that show up on the coloured hero in both themes
const heroBar = { bgcolor: 'rgba(255, 255, 255, 0.22)' };

const PARAGRAPHS = [
  ['100%', '96%', '98%', '72%'],
  ['100%', '94%', '88%'],
  ['97%', '100%', '92%', '60%'],
];

interface ArticlePageSkeletonProps {
  /** Fetches the article again. Offered once loading is slow. */
  onRetry?: () => void;
}

export function ArticlePageSkeleton({ onRetry }: ArticlePageSkeletonProps) {
  const { isSlow, restart } = useSlowLoad();

  const handleRetry = useCallback(() => {
    restart();
    onRetry?.();
  }, [restart, onRetry]);

  return (
    <Box aria-busy="true" aria-label="Loading article">
      <SkeletonHero>
        <SkeletonHeroContent>
          <Skeleton
            variant="text"
            sx={{ ...heroBar, fontSize: '2.5rem', width: '90%' }}
          />
          <Skeleton
            variant="text"
            sx={{ ...heroBar, fontSize: '2.5rem', width: '60%', mb: 3 }}
          />
          <Skeleton
            variant="text"
            sx={{ ...heroBar, fontSize: '1.25rem', width: '80%', mb: 4 }}
          />
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <Skeleton variant="circular" width={56} height={56} sx={heroBar} />
            <Box>
              <Skeleton variant="text" width={120} sx={heroBar} />
              <Skeleton variant="text" width={80} sx={heroBar} />
            </Box>
          </Box>
        </SkeletonHeroContent>
      </SkeletonHero>

      <SkeletonContentSection>
        <SkeletonContentContainer maxWidth="lg">
          {isSlow && (
            <LoadRetryNotice
              title="Still fetching from QDN…"
              message="This article is taking longer than usual to arrive. You can keep waiting or try again."
              onRetry={onRetry ? handleRetry : undefined}
            />
          )}
          {PARAGRAPHS.map((lines, p) => (
            <Box key={p} sx={{ mb: 3 }}>
              {lines.map((width, i) => (
                <Skeleton
                  key={i}
                  variant="text"
                  sx={{ fontSize: '1.125rem', width }}
                />
              ))}
            </Box>
          ))}
        </SkeletonContentContainer>
      </SkeletonContentSection>
    </Box>
  );
}
