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
    transform: 'scale(1.05)',
  },
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none',
    '&:hover': { transform: 'none' },
    '&:hover .home-card-cover': { transform: 'scale(1.15)' },
    '&:hover .home-card-window': { transform: 'none' },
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

/** A steady hue per text, for covers that have no picture */
const textHue = (text: string) => {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return Math.abs(hash) % 360;
};

const WindowImage = styled('img')({
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  objectFit: 'cover',
  transition: 'opacity 0.4s ease, transform 0.6s ease',
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none',
  },
});

/**
 * The cover at the top of a card, as on the publication's own page: sharp,
 * cropped to fill. Without a picture, a soft colour of its own. `soft`
 * blurs a small stand-in (a 96px thumb) until the real cover arrives.
 * Decorative, so hidden from assistive technology; `children` sit on it,
 * such as a rank.
 */
export const CoverWindow = ({
  src,
  soft = false,
  seed,
  children,
}: {
  src?: string | null;
  soft?: boolean;
  /** Picks the colour shown without a picture, e.g. the title */
  seed: string;
  children?: ReactNode;
}) => {
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const shows = !!src && failedSrc !== src;
  const hue = textHue(seed);

  return (
    <Box
      sx={({ palette }) => {
        const light = palette.mode === 'dark' ? 30 : 74;
        return {
          position: 'relative',
          height: COVER_WINDOW_HEIGHT,
          flexShrink: 0,
          overflow: 'hidden',
          background: `linear-gradient(135deg, hsl(${hue} 45% ${light}%) 0%, hsl(${(hue + 40) % 360} 50% ${light - 10}%) 100%)`,
        };
      }}
    >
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
      {/* A light shade at the top, so a rank or a corner button reads on any picture */}
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          inset: 0,
          background:
            'linear-gradient(180deg, rgba(0,0,0,0.32) 0%, rgba(0,0,0,0) 45%)',
          pointerEvents: 'none',
        }}
      />
      {children}
    </Box>
  );
};
