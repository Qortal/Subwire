import type { CSSProperties } from 'react';
import { Avatar, Box, Container, Typography } from '@mui/material';
import { styled, type CSSObject, type Theme } from '@mui/material/styles';

/**
 * The header of an article as the reading page shows it: the cover behind
 * the title and subtitle. The Write and Edit pages use the same styles, so
 * the writer sees the header as readers will.
 */

export const HeroSection = styled(Box)(({ theme }) => ({
  minHeight: 400,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background:
    theme.palette.mode === 'light'
      ? 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)'
      : 'linear-gradient(135deg, #4c5fd7 0%, #5a3a7e 100%)',
  position: 'relative',
  overflow: 'hidden',
  paddingTop: theme.spacing(8),
  paddingBottom: theme.spacing(8),
  '&::before': {
    content: '""',
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background:
      'radial-gradient(circle at 30% 50%, rgba(255, 255, 255, 0.1) 0%, transparent 60%)',
    pointerEvents: 'none',
  },
}));

/**
 * The cover behind the hero, darkened so white text stays readable. The
 * image goes in `style` (heroCoverStyle), not `sx`: a cover can be a data URL
 * of 100 KB or more, too big to hash into a class on every render.
 */
export const heroCoverSx = {
  backgroundSize: 'cover',
  backgroundPosition: 'center',
  backgroundRepeat: 'no-repeat',
} as const;

export const heroCoverStyle = (coverUrl?: string): CSSProperties =>
  coverUrl
    ? {
        backgroundImage: `linear-gradient(rgba(0, 0, 0, 0.65), rgba(0, 0, 0, 0.65)), url("${coverUrl}")`,
      }
    : {};

// A full-width column (up to 800px), so a short title starts where a long
// one does, on the reading page and in the editor alike.
export const HeroContent = styled(Box)({
  position: 'relative',
  zIndex: 1,
  boxSizing: 'border-box',
  width: '100%',
  maxWidth: 800,
  margin: '0 auto',
  padding: '0 24px',
});

export const ContentSection = styled(Box)(({ theme }) => ({
  marginTop: theme.spacing(-6),
  position: 'relative',
  zIndex: 2,
}));

export const ContentContainer = styled(Container)(({ theme }) => ({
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

/** On top of the variant="h1" typography. */
export const articleTitleStyles = (theme: Theme): CSSObject => ({
  fontWeight: 700,
  marginBottom: theme.spacing(3),
  fontSize: '2.5rem',
  lineHeight: 1.3,
  color: 'white',
  textShadow: '0 2px 8px rgba(0, 0, 0, 0.2)',
  [theme.breakpoints.down('md')]: {
    fontSize: '2rem',
  },
  [theme.breakpoints.down('sm')]: {
    fontSize: '1.75rem',
  },
});

/** On top of the body1 typography. */
export const articleSubtitleStyles = (theme: Theme): CSSObject => ({
  fontSize: '1.25rem',
  color: 'rgba(255, 255, 255, 0.9)',
  marginBottom: theme.spacing(4),
  lineHeight: 1.6,
  [theme.breakpoints.down('sm')]: {
    fontSize: '1.1rem',
  },
});

export const ArticleTitle = styled(Typography)(({ theme }) =>
  articleTitleStyles(theme)
);

export const ArticleSubtitle = styled(Typography)(({ theme }) =>
  articleSubtitleStyles(theme)
);

export const HeroAvatar = styled(Avatar)(() => ({
  width: 56,
  height: 56,
  border: '3px solid rgba(255, 255, 255, 0.3)',
  boxShadow: '0 4px 12px rgba(0, 0, 0, 0.2)',
}));
