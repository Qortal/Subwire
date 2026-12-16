import { alpha, styled } from '@mui/material/styles';
import { Box, ButtonBase, Paper, Typography } from '@mui/material';
import {
  ArticleHeading,
  scrollToHeading,
} from '../../hooks/useArticleHeadings';
import { TOC_RAIL_MEDIA } from './readerConstants';

const TocItem = styled(ButtonBase, {
  shouldForwardProp: (prop) => prop !== 'active' && prop !== 'depth',
})<{ active: boolean; depth: number }>(({ theme, active, depth }) => ({
  display: 'block',
  width: '100%',
  textAlign: 'left',
  padding: theme.spacing(0.75, 1.5),
  paddingLeft: theme.spacing(1.5 + depth * 1.75),
  borderLeft: `2px solid ${active ? theme.palette.primary.main : 'transparent'}`,
  borderRadius: `0 ${theme.shape.borderRadius}px ${theme.shape.borderRadius}px 0`,
  fontSize: depth === 0 ? '0.9rem' : '0.85rem',
  fontWeight: active ? 600 : depth === 0 ? 500 : 400,
  lineHeight: 1.4,
  color: active ? theme.palette.primary.main : theme.palette.text.secondary,
  backgroundColor: active
    ? alpha(theme.palette.primary.main, 0.08)
    : 'transparent',
  transition: 'background-color 0.2s ease, color 0.2s ease',
  '&:hover': {
    color: theme.palette.text.primary,
    backgroundColor: alpha(theme.palette.text.primary, 0.05),
  },
  '&.Mui-focusVisible': {
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: -2,
  },
}));

interface TocListProps {
  headings: ArticleHeading[];
  activeIndex: number;
  /** Called instead of scrolling, when given. */
  onSelect?: (heading: ArticleHeading) => void;
}

export const TocList = ({ headings, activeIndex, onSelect }: TocListProps) => (
  <Box component="nav" aria-label="Contents">
    {headings.map((heading, index) => (
      <TocItem
        key={heading.id}
        active={index === activeIndex}
        depth={heading.depth}
        aria-current={index === activeIndex ? 'location' : undefined}
        onClick={() =>
          onSelect ? onSelect(heading) : scrollToHeading(heading)
        }
      >
        {heading.text}
      </TocItem>
    ))}
  </Box>
);

interface TocRailProps {
  headings: ArticleHeading[];
  activeIndex: number;
  visible: boolean;
}

/** The contents as a fixed side rail on wide screens, shown while reading. */
export const TocRail = ({ headings, activeIndex, visible }: TocRailProps) => (
  <Paper
    variant="outlined"
    data-reader-no-print
    aria-hidden={!visible}
    sx={{
      display: 'none',
      [TOC_RAIL_MEDIA]: { display: 'block' },
      position: 'fixed',
      top: 88,
      right: 16,
      width: 'clamp(180px, calc(50vw - 474px), 280px)',
      maxHeight: 'calc(100vh - 176px)',
      overflowY: 'auto',
      zIndex: 90,
      py: 1.5,
      pr: 1,
      borderRadius: 3,
      opacity: visible ? 1 : 0,
      visibility: visible ? 'visible' : 'hidden',
      transform: visible ? 'none' : 'translateY(8px)',
      transition:
        'opacity 0.25s ease, transform 0.25s ease, visibility 0.25s ease',
    }}
  >
    <Typography
      variant="overline"
      color="text.secondary"
      sx={{ display: 'block', px: 1.5, mb: 0.5, lineHeight: 2 }}
    >
      Contents
    </Typography>
    <TocList headings={headings} activeIndex={activeIndex} />
  </Paper>
);
