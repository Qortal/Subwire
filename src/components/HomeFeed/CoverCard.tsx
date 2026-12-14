import { ReactNode, useState } from 'react';
import { alpha, styled } from '@mui/material/styles';
import { Box, Card } from '@mui/material';
import { COVER_WINDOW_HEIGHT } from './coverWindowSx';

/** Card used by the home page's personal sections */
export const HomeCard = styled(Card)(({ theme }) => ({
  position: 'relative',
  height: '100%',
  overflow: 'hidden',
  isolation: 'isolate',
  border: `1px solid ${theme.palette.divider}`,
  borderRadius: 12,
  backgroundColor: theme.palette.background.paper,
  transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
  '& > .MuiCardActionArea-root': {
    position: 'relative',
    zIndex: 1,
  },
  '&:hover': {
    borderColor: theme.palette.primary.main,
    transform: 'translateY(-2px)',
    boxShadow:
      theme.palette.mode === 'light'
        ? '0 8px 16px rgba(0, 0, 0, 0.08)'
        : '0 8px 16px rgba(0, 0, 0, 0.5)',
  },
  '&:hover .home-card-cover': {
    transform: 'scale(1.2)',
  },
  '&:hover .home-card-window': {
    transform: 'scale(1.08)',
  },
  '&:hover .home-card-shade': {
    opacity: 0.55,
  },
  '&:hover .home-card-panel': {
    boxShadow:
      theme.palette.mode === 'light'
        ? '0 -6px 22px rgba(0, 0, 0, 0.14)'
        : '0 -6px 22px rgba(0, 0, 0, 0.6)',
  },
  '&:hover .home-card-title': {
    color: theme.palette.primary.main,
  },
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none',
    '&:hover': { transform: 'none' },
    '&:hover .home-card-cover': { transform: 'scale(1.15)' },
    '&:hover .home-card-window': { transform: 'none' },
    '&:hover .home-card-shade': { opacity: 1 },
  },
}));

const CoverImage = styled('img')({
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  objectFit: 'cover',
  // A strong blur keeps lettering and logos in the cover from showing
  // through the text; the scale keeps the blurred edges outside the card
  filter: 'blur(10px) saturate(1.1)',
  transform: 'scale(1.15)',
  transition: 'opacity 0.4s ease, transform 0.6s ease',
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none',
  },
});

const CoverShade = styled('div')(({ theme }) => {
  const paper = theme.palette.background.paper;
  const isLight = theme.palette.mode === 'light';
  return {
    position: 'absolute',
    inset: 0,
    background: `linear-gradient(180deg, ${alpha(paper, isLight ? 0.66 : 0.6)} 0%, ${alpha(paper, isLight ? 0.88 : 0.85)} 50%, ${alpha(paper, isLight ? 0.97 : 0.96)} 100%)`,
  };
});

/**
 * A dimmed, heavily blurred cover behind a HomeCard's content. Decorative
 * only, so it is hidden from assistive technology. Fades in once decoded.
 */
export const CoverBackdrop = ({ src }: { src: string }) => {
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (failedSrc === src) return null;

  return (
    <Box
      aria-hidden
      sx={{ position: 'absolute', inset: 0, zIndex: 0, pointerEvents: 'none' }}
    >
      <CoverImage
        className="home-card-cover"
        src={src}
        alt=""
        decoding="async"
        draggable={false}
        onLoad={() => setLoadedSrc(src)}
        onError={() => setFailedSrc(src)}
        style={{ opacity: loadedSrc === src ? 1 : 0 }}
      />
      <CoverShade />
    </Box>
  );
};

const WindowImage = styled('img')({
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  objectFit: 'cover',
  transition:
    'opacity 0.4s ease, transform 0.6s cubic-bezier(0.22, 1, 0.36, 1)',
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none',
  },
});

/**
 * The cover at the top of a card, as the publication's own page shows it:
 * the picture under a dark shade (lighter on hover), or the page's purple
 * gradient without one. `soft` blurs a small stand-in (a 96px thumb) until
 * the real cover arrives. Decorative, so hidden from assistive technology;
 * `children` sit on it, such as a rank.
 */
export const CoverWindow = ({
  src,
  soft = false,
  children,
}: {
  src?: string | null;
  soft?: boolean;
  children?: ReactNode;
}) => {
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const shows = !!src && failedSrc !== src;

  return (
    <Box
      sx={({ palette }) => ({
        position: 'relative',
        height: COVER_WINDOW_HEIGHT,
        flexShrink: 0,
        overflow: 'hidden',
        // As the publication's page without a cover
        background:
          palette.mode === 'light'
            ? 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)'
            : 'linear-gradient(135deg, #4c5fd7 0%, #5a3a7e 100%)',
      })}
    >
      {!shows && (
        <Box
          aria-hidden
          sx={{
            position: 'absolute',
            inset: 0,
            background:
              'radial-gradient(circle at 30% 50%, rgba(255, 255, 255, 0.14) 0%, transparent 60%)',
          }}
        />
      )}
      {shows && (
        <WindowImage
          aria-hidden
          className="home-card-window"
          src={src}
          alt=""
          decoding="async"
          draggable={false}
          onLoad={() => setLoadedSrc(src)}
          onError={() => setFailedSrc(src)}
          style={{
            opacity: loadedSrc === src ? 1 : 0,
            filter: soft ? 'blur(6px)' : undefined,
          }}
        />
      )}
      {/* The shade, as on the publication's page, a little lighter on hover */}
      {shows && (
        <Box
          aria-hidden
          className="home-card-shade"
          sx={{
            position: 'absolute',
            inset: 0,
            background:
              'linear-gradient(180deg, rgba(0, 0, 0, 0.55) 0%, rgba(0, 0, 0, 0.4) 100%)',
            transition: 'opacity 0.4s ease',
            pointerEvents: 'none',
          }}
        />
      )}
      {children}
    </Box>
  );
};
