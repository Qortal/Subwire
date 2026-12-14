import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  Box,
  Grow,
  Paper,
  Popper,
  Portal,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { styled } from '@mui/material/styles';

/**
 * How a preview was opened, which decides how it closes: `hover` when the
 * mouse leaves (or on a click elsewhere), `pinned` (a mouse click) and
 * `keyboard` on a click elsewhere or Escape, `touch` on a tap anywhere outside
 * it.
 */
type Mode = 'hover' | 'pinned' | 'touch' | 'keyboard';

const OPEN_DELAY_MS = 300;
// From one preview to the next: quick, but long enough that a pointer only
// crossing another count on its way into a preview doesn't switch.
const SWITCH_DELAY_MS = 100;
// Time to move the pointer from the count into its preview.
const CLOSE_DELAY_MS = 200;
// Right after one preview closes, the next one opens as quickly.
const SKIP_DELAY_MS = 500;

const TABBABLE =
  'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Below the count first, so the card's title stays in view. With no room
// below (near the bottom of the screen), beside the count and just above its
// row: the row's other counts stay in reach and only the end of a long title
// is covered. Above the count, over the title, when the side has no room
// either (narrow screens). When the whole card fits on no side (a tall card
// mid-screen on a phone), it moves up or down to stay on screen, over the
// count if need be, so none of it (such as "Read all …") is cut off.
const POPPER_MODIFIERS = [
  {
    name: 'offset',
    options: {
      offset: ({
        placement,
        reference,
      }: {
        placement: string;
        reference: { height: number };
      }) =>
        placement.startsWith('right') ? [-(reference.height + 4), 6] : [-6, 6],
    },
  },
  {
    name: 'flip',
    options: { fallbackPlacements: ['right-end', 'top-start'] },
  },
  { name: 'preventOverflow', options: { padding: 8, altAxis: true } },
];

// The corner each placement grows from: the one nearest the count.
const GROW_FROM: Record<string, string> = {
  'bottom-start': 'left top',
  'right-end': 'left bottom',
  'top-start': 'left bottom',
};

interface PreviewHandle {
  close: () => void;
  /** Opened by a click, a tap or the keyboard: a passing mouse leaves it be. */
  isSticky: () => boolean;
}

// One preview at a time, across every card on the page.
let openPreview: PreviewHandle | null = null;
let lastClosedAt = 0;

const TriggerButton = styled('button')(({ theme }) => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 2,
  position: 'relative',
  margin: '0 -3px',
  padding: '0 3px',
  border: 0,
  borderRadius: 6,
  background: 'none',
  color: 'inherit',
  font: 'inherit',
  lineHeight: 'inherit',
  letterSpacing: 'inherit',
  cursor: 'pointer',
  WebkitTapHighlightColor: 'transparent',
  transition: 'color 120ms ease',
  '&:hover, &[aria-expanded="true"]': {
    color: theme.palette.primary.main,
  },
  '&:focus-visible': {
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: 1,
  },
  // A bigger target for fingers, without moving anything around it.
  '@media (pointer: coarse)': {
    '&::after': {
      content: '""',
      position: 'absolute',
      inset: '-8px -4px',
    },
  },
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none',
  },
}));

const PreviewPaper = styled(Paper)(({ theme }) => {
  const dark = theme.palette.mode === 'dark';
  return {
    boxSizing: 'border-box',
    maxWidth: 'calc(100vw - 16px)',
    padding: theme.spacing(1.5),
    borderRadius: 12,
    border: `1px solid ${dark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.08)'}`,
    backgroundColor: dark ? '#222222' : theme.palette.background.paper,
    boxShadow: dark
      ? '0 12px 32px rgba(0, 0, 0, 0.6)'
      : '0 12px 32px rgba(15, 23, 42, 0.14), 0 2px 6px rgba(15, 23, 42, 0.06)',
    color: theme.palette.text.primary,
    textAlign: 'left',
    whiteSpace: 'normal',
    cursor: 'default',
    outline: 'none',
  };
});

/** A preview's heading: an icon, a title and a quieter detail after it. */
export function PreviewHeading({
  id,
  icon,
  iconColor = 'primary.main',
  detail,
  children,
}: {
  /** The id the preview passes in: the heading names the preview. */
  id: string;
  icon: ReactNode;
  iconColor?: string;
  detail?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 0.75,
        mb: 1.25,
        color: iconColor,
        '& > svg': { fontSize: 16 },
      }}
    >
      {icon}
      <Typography
        id={id}
        component="h2"
        sx={{
          fontSize: '0.8125rem',
          fontWeight: 700,
          lineHeight: 1.4,
          color: 'text.primary',
        }}
      >
        {children}
        {detail !== undefined && (
          <Box
            component="span"
            sx={{ fontWeight: 500, color: 'text.secondary' }}
          >
            {' '}
            {detail}
          </Box>
        )}
      </Typography>
    </Box>
  );
}

interface PreviewPopperProps {
  anchorEl: HTMLElement;
  open: boolean;
  id: string;
  titleId: string;
  width: number;
  paperRef: RefObject<HTMLDivElement | null>;
  focusOnMount: RefObject<boolean>;
  onPointerEnter: (event: ReactPointerEvent) => void;
  onPointerLeave: (event: ReactPointerEvent) => void;
  onClick: (event: ReactMouseEvent<HTMLDivElement>) => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
  onExited: () => void;
  children: ReactNode;
}

/** The floating card: mounted from its first opening until it has faded out. */
function PreviewPopper({
  anchorEl,
  open,
  id,
  titleId,
  width,
  paperRef,
  focusOnMount,
  onPointerEnter,
  onPointerLeave,
  onClick,
  onKeyDown,
  onExited,
  children,
}: PreviewPopperProps) {
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)', {
    noSsr: true,
  });
  const popper = useRef<{ update: () => unknown } | null>(null);
  const [paper, setPaper] = useState<HTMLDivElement | null>(null);

  const setPopper = useCallback(
    (instance: { update: () => unknown } | null) => {
      popper.current = instance;
    },
    []
  );

  const attachPaper = useCallback(
    (node: HTMLDivElement | null) => {
      paperRef.current = node;
      setPaper(node);
      if (node && focusOnMount.current) {
        focusOnMount.current = false;
        node.focus({ preventScroll: true });
      }
    },
    [paperRef, focusOnMount]
  );

  // Popper places the card once. When its content changes size (the data
  // arriving), place it again, so a card shown above the count never grows
  // over it.
  useEffect(() => {
    if (!paper || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      popper.current?.update();
    });
    observer.observe(paper);
    return () => observer.disconnect();
  }, [paper]);

  return (
    <Popper
      open={open}
      anchorEl={anchorEl}
      placement="bottom-start"
      transition
      modifiers={POPPER_MODIFIERS}
      popperRef={setPopper}
      sx={{ zIndex: (theme) => theme.zIndex.modal + 1 }}
    >
      {({ TransitionProps, placement }) => (
        <Grow
          {...TransitionProps}
          timeout={reduceMotion ? 0 : { enter: 160, exit: 110 }}
          style={{
            transformOrigin: GROW_FROM[placement ?? ''] ?? 'left top',
          }}
          onExited={() => {
            TransitionProps?.onExited();
            onExited();
          }}
        >
          <PreviewPaper
            ref={attachPaper}
            id={id}
            role="dialog"
            aria-labelledby={titleId}
            tabIndex={-1}
            elevation={0}
            onPointerEnter={onPointerEnter}
            onPointerLeave={onPointerLeave}
            onClick={onClick}
            onKeyDown={onKeyDown}
            sx={{ width }}
          >
            {children}
          </PreviewPaper>
        </Grow>
      )}
    </Popper>
  );
}

export interface EngagementPreviewProps {
  /** The count's accessible name, e.g. "4 likes, show who liked". */
  label: string;
  /** What the count shows: an icon and a number. */
  children: ReactNode;
  /**
   * The preview's content, rendered only while it is open. Its heading takes
   * the id passed in, which names the preview.
   */
  renderContent: (titleId: string) => ReactNode;
  /** Called when the preview may be about to open, to get its data ready. */
  onWarm?: () => void;
  /**
   * What a mouse click does instead of pinning the preview open (a mouse
   * shows it on hover already), e.g. open the article at its comments.
   */
  onMouseClick?: () => void;
  /** The preview's width in pixels (never wider than the screen). */
  width?: number;
}

/**
 * A small count on an article card (likes, comments) that shows a preview
 * card: on hover with a mouse, on a tap on touch screens, and with Enter or
 * Space from the keyboard. Its clicks never reach the card underneath.
 */
export function EngagementPreview({
  label,
  children,
  renderContent,
  onWarm,
  onMouseClick,
  width = 300,
}: EngagementPreviewProps) {
  const [mode, setMode] = useState<Mode | null>(null);
  // The mode as it is now, before React has rendered it: the pointer and timer
  // handlers read this, so a leave that comes before that render still counts.
  const modeRef = useRef<Mode | null>(null);
  // Set from the first opening until the closing transition has ended.
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const paperRef = useRef<HTMLDivElement | null>(null);
  const focusOnMount = useRef(false);
  const openTimer = useRef<number | undefined>(undefined);
  const closeTimer = useRef<number | undefined>(undefined);
  const pointerType = useRef('mouse');
  const handle = useRef<PreviewHandle | null>(null);
  const id = useId();
  const titleId = `${id}-title`;

  if (!handle.current) {
    const self: PreviewHandle = {
      close: () => {
        window.clearTimeout(openTimer.current);
        window.clearTimeout(closeTimer.current);
        // Focus in the preview would fall to the page when it goes: it goes
        // back to the count instead.
        if (paperRef.current?.contains(document.activeElement)) {
          triggerRef.current?.focus({ preventScroll: true });
        }
        modeRef.current = null;
        setMode(null);
        if (openPreview === self) {
          openPreview = null;
          lastClosedAt = Date.now();
        }
      },
      isSticky: () => modeRef.current !== null && modeRef.current !== 'hover',
    };
    handle.current = self;
  }
  const self = handle.current;
  const close = self.close;

  const open = (next: Mode) => {
    window.clearTimeout(openTimer.current);
    window.clearTimeout(closeTimer.current);
    if (openPreview && openPreview !== self) openPreview.close();
    openPreview = self;
    modeRef.current = next;
    onWarm?.();
    if (next === 'keyboard') {
      if (paperRef.current) paperRef.current.focus({ preventScroll: true });
      else focusOnMount.current = true;
    }
    setAnchorEl(triggerRef.current);
    setMode(next);
  };

  const closeAndFocusTrigger = () => {
    triggerRef.current?.focus();
    close();
  };

  // Hover: open after a short delay, close a moment after the pointer has
  // left both the count and its preview. One hover preview gives way to the
  // next quickly; one opened by a click, a tap or the keyboard only when
  // another count is hovered as long as usual, not when the mouse passes.
  const startHover = () => {
    window.clearTimeout(closeTimer.current);
    if (modeRef.current) return;
    window.clearTimeout(openTimer.current);
    const soon = openPreview
      ? !openPreview.isSticky()
      : Date.now() - lastClosedAt < SKIP_DELAY_MS;
    openTimer.current = window.setTimeout(
      () => open('hover'),
      soon ? SWITCH_DELAY_MS : OPEN_DELAY_MS
    );
  };

  const endHover = () => {
    window.clearTimeout(openTimer.current);
    if (modeRef.current !== 'hover') return;
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(close, CLOSE_DELAY_MS);
  };

  // Escape closes it wherever the focus is (inside, the preview handles it).
  useEffect(() => {
    if (!mode) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const onTrigger = document.activeElement === triggerRef.current;
      self.close();
      if (onTrigger) triggerRef.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mode, self]);

  // A click anywhere else closes it (a hover card too, should the pointer ever
  // leave it open). After a tap, the backdrop takes the next tap instead.
  useEffect(() => {
    if (!mode || mode === 'touch') return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (
        target &&
        (paperRef.current?.contains(target) ||
          triggerRef.current?.contains(target))
      ) {
        return;
      }
      self.close();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () =>
      document.removeEventListener('pointerdown', onPointerDown, true);
  }, [mode, self]);

  useEffect(
    () => () => {
      window.clearTimeout(openTimer.current);
      window.clearTimeout(closeTimer.current);
      if (openPreview === self) openPreview = null;
    },
    [self]
  );

  const onTriggerClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    // The card around the count opens the article: not on this click.
    event.stopPropagation();
    event.preventDefault();
    const how = event.detail === 0 ? 'keyboard' : pointerType.current;
    const current = modeRef.current;
    if (how === 'mouse') {
      if (onMouseClick) {
        close();
        onMouseClick();
      } else if (current === 'pinned') {
        close();
      } else {
        open('pinned');
      }
      return;
    }
    if (current && current !== 'hover') close();
    else open(how === 'keyboard' ? 'keyboard' : 'touch');
  };

  const onPaperKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    // Keys pressed in the preview are its own, not the card's.
    event.stopPropagation();
    if (event.key === 'Escape') {
      closeAndFocusTrigger();
      return;
    }
    if (event.key !== 'Tab') return;
    const paper = event.currentTarget;
    const items = Array.from(paper.querySelectorAll<HTMLElement>(TABBABLE));
    const active = document.activeElement;
    const atStart = active === paper || active === items[0];
    const atEnd = items.length === 0 || active === items[items.length - 1];
    if (event.shiftKey ? atStart : atEnd) {
      // Back to the count: Shift+Tab stops there, and Tab goes on from it to
      // whatever follows the count on the page.
      if (event.shiftKey) event.preventDefault();
      closeAndFocusTrigger();
    }
  };

  const onPaperClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    event.stopPropagation();
    // A link was followed: nothing left to preview.
    if ((event.target as Element).closest('a[href]')) close();
  };

  return (
    <>
      <TriggerButton
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={!!mode}
        aria-controls={mode ? id : undefined}
        onPointerEnter={(event) => {
          if (event.pointerType !== 'mouse') return;
          onWarm?.();
          startHover();
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') endHover();
        }}
        onPointerDown={(event) => {
          pointerType.current = event.pointerType;
          if (event.pointerType !== 'mouse') onWarm?.();
        }}
        onFocus={() => onWarm?.()}
        onClick={onTriggerClick}
      >
        {children}
      </TriggerButton>
      {mode === 'touch' && (
        <Portal>
          {/* Takes the tap that closes the preview, so it opens nothing */}
          <Box
            aria-hidden
            onClick={(event) => {
              event.stopPropagation();
              close();
            }}
            sx={{
              position: 'fixed',
              inset: 0,
              zIndex: (theme) => theme.zIndex.modal,
              WebkitTapHighlightColor: 'transparent',
            }}
          />
        </Portal>
      )}
      {anchorEl && (
        <PreviewPopper
          anchorEl={anchorEl}
          open={!!mode}
          id={id}
          titleId={titleId}
          width={width}
          paperRef={paperRef}
          focusOnMount={focusOnMount}
          onPointerEnter={(event) => {
            if (event.pointerType === 'mouse') {
              window.clearTimeout(closeTimer.current);
            }
          }}
          onPointerLeave={(event) => {
            if (event.pointerType === 'mouse') endHover();
          }}
          onClick={onPaperClick}
          onKeyDown={onPaperKeyDown}
          onExited={() => setAnchorEl(null)}
        >
          {renderContent(titleId)}
        </PreviewPopper>
      )}
    </>
  );
}
