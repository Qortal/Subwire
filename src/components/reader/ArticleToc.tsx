import { MouseEvent, useEffect, useId, useRef } from 'react';
import { useAtom } from 'jotai';
import { atomWithStorage } from 'jotai/utils';
import { alpha, styled } from '@mui/material/styles';
import {
  Box,
  Button,
  ButtonBase,
  IconButton,
  Paper,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  FormatListBulleted as ContentsIcon,
  LastPage as MinimizeIcon,
} from '@mui/icons-material';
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

// Whether the reader has minimized the side rail. Kept on this device only,
// like the text size, and read once.
const tocCollapsedAtom = atomWithStorage<boolean>(
  'subwire_toc_collapsed',
  false,
  undefined,
  { getOnInit: true }
);

const RAIL_TOP = 88;
const RAIL_RIGHT = 16;

/** Fades an element in or out without leaving it in the tab order. */
const fade = (shown: boolean) => ({
  opacity: shown ? 1 : 0,
  visibility: shown ? ('visible' as const) : ('hidden' as const),
  transform: shown ? 'none' : 'translateY(8px)',
  // Clicks pass through while it fades out, so the second click of a
  // double-click can't land on (and focus) a control that is going away
  pointerEvents: shown ? ('auto' as const) : ('none' as const),
  // Visible at once when shown, so it can take focus straight away, and
  // hidden only once it has faded out
  transition: `opacity 0.25s ease, transform 0.25s ease, visibility 0s linear ${
    shown ? '0s' : '0.25s'
  }`,
});

/**
 * Scrolls the rail just enough to show its current item below the sticky
 * header. Done by hand, as scrollIntoView could also move the page.
 */
const revealCurrent = (
  rail: HTMLElement,
  header: HTMLElement | null,
  behavior: ScrollBehavior
) => {
  const item = rail.querySelector<HTMLElement>('[aria-current="location"]');
  if (!item) return;
  const railBox = rail.getBoundingClientRect();
  const itemBox = item.getBoundingClientRect();
  // Clear of the header above and the rail's padding below
  const top = railBox.top + (header?.offsetHeight ?? 0) + 4;
  const bottom = railBox.bottom - 16;
  const delta =
    itemBox.top < top
      ? itemBox.top - top
      : itemBox.bottom > bottom
        ? itemBox.bottom - bottom
        : 0;
  if (delta) rail.scrollBy({ top: delta, behavior });
};

/**
 * The contents as a fixed side rail on wide screens, shown while reading.
 * The reader can minimize it to a small Contents tab at the same edge.
 */
export const TocRail = ({ headings, activeIndex, visible }: TocRailProps) => {
  const [storedCollapsed, setCollapsed] = useAtom(tocCollapsedAtom);
  const collapsed = storedCollapsed === true;
  const railId = useId();
  const hideRef = useRef<HTMLButtonElement>(null);
  const showRef = useRef<HTMLButtonElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  // Set when the reader toggles, so focus follows to the other control
  const moveFocus = useRef(false);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    (collapsed ? showRef : hideRef).current?.focus();
  }, [collapsed]);

  const toggle = (event: MouseEvent, next: boolean) => {
    // The other control appears under the pointer at once, so the second
    // click of a double-click would undo the first. Keys give detail 0.
    if (event.detail > 1) return;
    moveFocus.current = true;
    setCollapsed(next);
  };
  const railShown = visible && !collapsed;
  const tabShown = visible && collapsed;

  // Keeps the current section in view in the list: at once when the rail
  // opens, smoothly while reading
  const wasShown = useRef(false);
  useEffect(() => {
    const opening = !wasShown.current;
    wasShown.current = railShown;
    if (!railShown || !railRef.current) return;
    const smooth =
      !opening &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    revealCurrent(
      railRef.current,
      headerRef.current,
      smooth ? 'smooth' : 'auto'
    );
  }, [railShown, activeIndex]);
  const current = headings[activeIndex];

  return (
    <>
      <Paper
        ref={railRef}
        id={railId}
        variant="outlined"
        data-reader-no-print
        aria-hidden={!railShown}
        onScroll={(event) => {
          // A dataset flag rather than state, so scrolling doesn't re-render
          const rail = event.currentTarget;
          const scrolled = rail.scrollTop > 0 ? 'true' : 'false';
          if (rail.dataset.scrolled !== scrolled) {
            rail.dataset.scrolled = scrolled;
          }
        }}
        sx={{
          display: 'none',
          [TOC_RAIL_MEDIA]: { display: 'block' },
          position: 'fixed',
          top: RAIL_TOP,
          right: RAIL_RIGHT,
          width: 'clamp(180px, calc(50vw - 474px), 280px)',
          maxHeight: `calc(100vh - ${RAIL_TOP * 2}px)`,
          overflowY: 'auto',
          zIndex: 90,
          pb: 1.5,
          pr: 1,
          borderRadius: 3,
          ...fade(railShown),
          // An edge under the header once the list has scrolled beneath it
          '&[data-scrolled="true"] > [data-rail-header]': {
            borderBottomColor: 'divider',
          },
        }}
      >
        <Box
          ref={headerRef}
          data-rail-header
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            // Stays in reach while a long list scrolls
            position: 'sticky',
            top: 0,
            zIndex: 1,
            bgcolor: 'background.paper',
            pt: 1,
            pl: 1.5,
            pb: 0.5,
            mb: 0.5,
            borderBottom: '1px solid transparent',
            transition: 'border-color 0.2s ease',
          }}
        >
          <Typography
            variant="overline"
            color="text.secondary"
            sx={{ lineHeight: 2 }}
          >
            Contents
          </Typography>
          <Tooltip title="Minimize contents" placement="left">
            <IconButton
              ref={hideRef}
              size="small"
              aria-label="Minimize contents"
              aria-expanded
              aria-controls={railId}
              onClick={(event) => toggle(event, true)}
              sx={{ color: 'text.secondary', mr: -0.5 }}
            >
              <MinimizeIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>
        <TocList headings={headings} activeIndex={activeIndex} />
      </Paper>
      <Button
        ref={showRef}
        data-reader-no-print
        aria-hidden={!tabShown}
        aria-expanded={false}
        aria-controls={railId}
        aria-label={
          current
            ? `Show contents, now reading ${current.text}`
            : 'Show contents'
        }
        onClick={(event) => toggle(event, false)}
        startIcon={<ContentsIcon />}
        sx={(theme) => ({
          display: 'none',
          [TOC_RAIL_MEDIA]: { display: 'inline-flex' },
          position: 'fixed',
          top: RAIL_TOP,
          right: RAIL_RIGHT,
          zIndex: 90,
          px: 1.75,
          borderRadius: 5,
          border: `1px solid ${theme.palette.divider}`,
          bgcolor: 'background.paper',
          boxShadow: theme.shadows[2],
          color: 'text.secondary',
          textTransform: 'none',
          fontWeight: 600,
          '&:hover': {
            bgcolor: 'background.paper',
            color: 'text.primary',
            borderColor: alpha(theme.palette.primary.main, 0.5),
          },
          '&.Mui-focusVisible': {
            outline: `2px solid ${theme.palette.primary.main}`,
            outlineOffset: 2,
          },
          ...fade(tabShown),
        })}
      >
        Contents
      </Button>
    </>
  );
};
