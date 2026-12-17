import {
  FocusEvent as ReactFocusEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  RefObject,
  WheelEvent as ReactWheelEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Avatar,
  Box,
  Button,
  Skeleton,
  SxProps,
  Theme,
  Typography,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import { ArrowForward, Favorite } from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useIndexLikes } from '../../hooks/useIndexLikes';
import { useHiddenPublishers } from '../../hooks/useHiddenPublishers';
import {
  avatarUrl,
  fetchAvatarNames,
  rankedAuthors,
} from '../../utils/searchWriters';
import { likesByWriter } from '../../utils/writerLikes';
import type { AuthorStats } from '../../utils/searchIndex';
import { WriterRankInfo } from '../writers/WriterRankInfo';
import { rankColors } from '../writers/rankColors';

const TOP_WRITERS = 10;
// Fewer than this fit on screen at once, so they stand still
const MIN_TO_MOVE = 5;
// How fast the banner drifts, in pixels a second: slow enough to read
const DRIFT_SPEED = 10;
// How quickly it eases to a stop on hover and back up after (seconds)
const EASE_TIME = 0.5;
const CARD_HEIGHT = 64;
const GAP = 12;

// Fades the banner out at both ends instead of cutting the cards off
const edgeFade =
  'linear-gradient(90deg, transparent 0, #000 32px, #000 calc(100% - 32px), transparent 100%)';

interface TopWriter {
  rank: number;
  author: AuthorStats;
  likes: number;
}

const posts = (a: AuthorStats) => a.essays + a.episodes + a.groupPosts;

/** A writer in the banner: avatar in a ring of their rank's colour, the rank, name and likes */
const WriterCard = ({
  writer,
  hasAvatar,
  isCopy,
}: {
  writer: TopWriter;
  hasAvatar: boolean;
  /** The banner's second copy, for the loop: hidden from screen readers and Tab */
  isCopy?: boolean;
}) => {
  const navigate = useNavigate();
  const { rank, author, likes } = writer;
  const count = posts(author);
  const detail =
    likes > 0
      ? `${likes} ${likes === 1 ? 'like' : 'likes'}`
      : `${count} ${count === 1 ? 'publication' : 'publications'}`;

  return (
    <Box
      component="button"
      type="button"
      onClick={() => navigate(`/author/${encodeURIComponent(author.name)}`)}
      tabIndex={isCopy ? -1 : undefined}
      aria-hidden={isCopy || undefined}
      aria-label={
        isCopy ? undefined : `Number ${rank}, ${author.name}, ${detail}`
      }
      sx={({ palette }) => {
        const ring = rankColors(rank, palette.primary.main).bg;
        return {
          all: 'unset',
          boxSizing: 'border-box',
          cursor: 'pointer',
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          gap: 1.25,
          height: CARD_HEIGHT,
          pl: 1,
          pr: 2,
          borderRadius: '18px',
          border: `1px solid ${alpha(ring, rank <= 3 ? 0.55 : 0.28)}`,
          background: `linear-gradient(135deg, ${alpha(ring, palette.mode === 'dark' ? 0.16 : 0.12)} 0%, ${alpha(palette.background.paper, 0)} 70%)`,
          transition:
            'transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease',
          '&:hover, &:focus-visible': {
            transform: 'translateY(-2px)',
            borderColor: ring,
            boxShadow: `0 6px 18px ${alpha(ring, 0.28)}`,
          },
          '&:focus-visible': {
            outline: `2px solid ${palette.primary.main}`,
            outlineOffset: 2,
          },
        };
      }}
    >
      <Box sx={{ position: 'relative', flexShrink: 0 }}>
        <Box
          sx={({ palette }) => {
            const ring = rankColors(rank, palette.primary.main).bg;
            return {
              p: '2px',
              borderRadius: '50%',
              background: `conic-gradient(from 210deg, ${ring}, ${alpha(ring, 0.35)}, ${ring})`,
            };
          }}
        >
          <Avatar
            src={hasAvatar ? avatarUrl(author.name) : undefined}
            alt=""
            sx={({ palette }) => ({
              width: 44,
              height: 44,
              fontSize: 18,
              fontWeight: 700,
              border: `2px solid ${palette.background.paper}`,
            })}
          >
            {author.name.charAt(0).toUpperCase()}
          </Avatar>
        </Box>
        <Box
          aria-hidden
          sx={({ palette }) => {
            const { bg, fg } = rankColors(rank, palette.primary.main);
            return {
              position: 'absolute',
              right: -6,
              bottom: -4,
              minWidth: 22,
              height: 18,
              px: 0.5,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 9,
              bgcolor: bg,
              color: fg,
              fontSize: 10,
              fontWeight: 800,
              lineHeight: 1,
              border: `2px solid ${palette.background.paper}`,
            };
          }}
        >
          #{rank}
        </Box>
      </Box>
      <Box sx={{ minWidth: 0, textAlign: 'left' }}>
        <Typography
          noWrap
          sx={{
            fontSize: 14,
            fontWeight: 700,
            lineHeight: 1.3,
            maxWidth: 150,
            color: 'text.primary',
          }}
        >
          {author.name}
        </Typography>
        <Typography
          noWrap
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
            fontSize: 12,
            lineHeight: 1.4,
            color: 'text.secondary',
          }}
        >
          {likes > 0 && (
            <Favorite sx={{ fontSize: 12, color: 'error.main' }} aria-hidden />
          )}
          {detail}
        </Typography>
      </Box>
    </Box>
  );
};

/** The way to every writer, beside the banner */
const SeeMoreWriters = () => {
  const navigate = useNavigate();
  return (
    <Button
      onClick={() => navigate('/writers')}
      endIcon={<ArrowForward />}
      sx={({ palette }) => ({
        flexShrink: 0,
        height: CARD_HEIGHT,
        px: { xs: 1.75, sm: 2.5 },
        borderRadius: '18px',
        textTransform: 'none',
        fontWeight: 700,
        fontSize: { xs: 13, sm: 14 },
        whiteSpace: 'nowrap',
        color:
          palette.mode === 'dark'
            ? palette.primary.light
            : palette.primary.dark,
        bgcolor: alpha(palette.primary.main, 0.12),
        border: `1px solid ${alpha(palette.primary.main, 0.35)}`,
        '& .MuiButton-endIcon': { transition: 'transform 0.2s ease' },
        '&:hover': {
          bgcolor: alpha(palette.primary.main, 0.2),
          borderColor: palette.primary.main,
        },
        '&:hover .MuiButton-endIcon': { transform: 'translateX(3px)' },
      })}
    >
      See more
    </Button>
  );
};

/** Past this many pixels a press on the banner is a drag, not a click */
const DRAG_THRESHOLD = 6;
// The fastest a flick may send the banner, in pixels a second
const MAX_FLING = 1200;

interface MarqueeState {
  offset: number;
  speed: number;
  hovered: boolean;
  focused: boolean;
  pointerId: number | null;
  startX: number;
  startOffset: number;
  lastX: number;
  lastTime: number;
  /** The pointer's speed during a drag, smoothed, in pixels a second */
  dragSpeed: number;
  dragging: boolean;
  /** A drag just ended: the click that follows it doesn't open a writer */
  swallowClick: boolean;
}

/**
 * Moves the track (which holds the writers twice, so shifting it by half its
 * width starts it over unseen) in a loop. It drifts on its own, eases to a
 * stop while the mouse is over it or a card has keyboard focus, and eases
 * back after. It can be dragged with a mouse, a finger or a pen, and a flick
 * carries on and slows back to the drift; a sideways scroll on a touchpad
 * moves it too. It runs only while on screen. For readers who ask for less
 * motion it doesn't drift, but can still be dragged.
 */
function useMarquee(trackRef: RefObject<HTMLElement | null>, enabled: boolean) {
  const state = useRef<MarqueeState>({
    offset: 0,
    // From still, so the banner eases into motion when it appears
    speed: 0,
    hovered: false,
    focused: false,
    pointerId: null,
    startX: 0,
    startOffset: 0,
    lastX: 0,
    lastTime: 0,
    dragSpeed: 0,
    dragging: false,
    swallowClick: false,
  });

  useEffect(() => {
    const track = trackRef.current;
    if (!enabled || !track) return;
    const m = state.current;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let last = 0;

    const step = (now: number) => {
      // A long gap (a hidden tab) counts as one short step, not a jump
      const seconds = last ? Math.min((now - last) / 1000, 0.1) : 0;
      last = now;
      if (!m.dragging) {
        const resting = m.hovered || m.focused || reduceMotion.matches;
        const target = resting ? 0 : DRIFT_SPEED;
        m.speed += (target - m.speed) * (1 - Math.exp(-seconds / EASE_TIME));
        m.offset += m.speed * seconds;
      }
      const half = track.scrollWidth / 2;
      m.offset = half > 0 ? ((m.offset % half) + half) % half : 0;
      track.style.transform = `translate3d(${-m.offset}px, 0, 0)`;
      frame = requestAnimationFrame(step);
    };
    const start = () => {
      if (frame) return;
      last = 0;
      frame = requestAnimationFrame(step);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };
    // The pointer can leave the app's frame without a leave event, e.g.
    // when the window loses focus: don't stay held then
    const unhold = () => {
      m.hovered = false;
    };

    const observer =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver((entries) => {
            if (entries.some((entry) => entry.isIntersecting)) start();
            else stop();
          });
    if (observer) observer.observe(track);
    else start();
    window.addEventListener('blur', unhold);
    document.documentElement.addEventListener('mouseleave', unhold);
    return () => {
      stop();
      observer?.disconnect();
      window.removeEventListener('blur', unhold);
      document.documentElement.removeEventListener('mouseleave', unhold);
      track.style.transform = '';
    };
  }, [trackRef, enabled]);

  const endDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const m = state.current;
    if (m.pointerId !== event.pointerId) return;
    m.pointerId = null;
    if (m.dragging) {
      m.dragging = false;
      m.swallowClick = true;
      // After a drag it moves on even under the mouse, until the mouse
      // leaves and comes back
      m.hovered = false;
      // The flick carries on, then eases back to the drift
      m.speed = Math.max(-MAX_FLING, Math.min(MAX_FLING, m.dragSpeed));
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    }
    // A finger or pen never hovers: nothing holds the banner after it
    if (event.pointerType !== 'mouse') m.hovered = false;
  };

  return {
    onPointerEnter: (event: ReactPointerEvent<HTMLElement>) => {
      if (event.pointerType === 'mouse') state.current.hovered = true;
    },
    onPointerLeave: (event: ReactPointerEvent<HTMLElement>) => {
      if (event.pointerType === 'mouse') state.current.hovered = false;
    },
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
      if (!enabled || event.button !== 0) return;
      const m = state.current;
      m.pointerId = event.pointerId;
      m.startX = event.clientX;
      m.startOffset = m.offset;
      m.lastX = event.clientX;
      m.lastTime = event.timeStamp;
      m.dragSpeed = 0;
      m.swallowClick = false;
    },
    onPointerMove: (event: ReactPointerEvent<HTMLElement>) => {
      const m = state.current;
      if (m.pointerId !== event.pointerId) return;
      const moved = event.clientX - m.startX;
      if (!m.dragging) {
        if (Math.abs(moved) < DRAG_THRESHOLD) return;
        // Captured only now, so a plain click still reaches its card
        m.dragging = true;
        m.speed = 0;
        event.currentTarget.setPointerCapture(event.pointerId);
      }
      m.offset = m.startOffset - moved;
      const seconds = (event.timeStamp - m.lastTime) / 1000;
      if (seconds > 0) {
        const speed = -(event.clientX - m.lastX) / seconds;
        m.dragSpeed = m.dragSpeed * 0.6 + speed * 0.4;
      }
      m.lastX = event.clientX;
      m.lastTime = event.timeStamp;
    },
    onPointerUp: endDrag,
    onPointerCancel: endDrag,
    onClickCapture: (event: ReactMouseEvent<HTMLElement>) => {
      const m = state.current;
      if (!m.swallowClick) return;
      m.swallowClick = false;
      event.preventDefault();
      event.stopPropagation();
    },
    onWheel: (event: ReactWheelEvent<HTMLElement>) => {
      // A sideways scroll (touchpad, or Shift and the wheel) moves it
      const sideways =
        Math.abs(event.deltaX) > Math.abs(event.deltaY)
          ? event.deltaX
          : event.shiftKey
            ? event.deltaY
            : 0;
      if (!enabled || !sideways) return;
      const m = state.current;
      m.offset += sideways;
      m.speed = 0;
    },
    onFocus: (event: ReactFocusEvent<HTMLElement>) => {
      // Only keyboard focus holds it: a click's focus would keep it still
      state.current.focused = event.target.matches(':focus-visible');
    },
    onBlur: (event: ReactFocusEvent<HTMLElement>) => {
      if (event.currentTarget.contains(event.relatedTarget)) return;
      state.current.focused = false;
    },
  };
}

/**
 * The banner: the writers drifting sideways in a loop, which can be dragged
 * and eases to a stop under the mouse
 */
const WritersBanner = ({ writers }: { writers: TopWriter[] }) => {
  const [avatarNames, setAvatarNames] = useState<Set<string>>(new Set());
  const key = useMemo(
    () => writers.map((w) => w.author.name).join('\n'),
    [writers]
  );
  const moves = writers.length >= MIN_TO_MOVE;
  const trackRef = useRef<HTMLDivElement>(null);
  const marquee = useMarquee(trackRef, moves);

  // Only names with an avatar get one, so the others show their letter
  // instead of a broken image
  useEffect(() => {
    if (!key) return;
    const ctrl = new AbortController();
    fetchAvatarNames(key.split('\n'), ctrl.signal)
      .then(setAvatarNames)
      .catch(() => {
        // Letters instead of avatars.
      });
    return () => ctrl.abort();
  }, [key]);

  const copy = (isCopy: boolean) => (
    <Box
      sx={{
        display: 'flex',
        gap: `${GAP}px`,
        // The gap after the last card too, so both copies are the same width
        pr: `${GAP}px`,
        flexShrink: 0,
      }}
    >
      {writers.map((writer) => (
        <WriterCard
          key={writer.author.name}
          writer={writer}
          hasAvatar={avatarNames.has(writer.author.name)}
          isCopy={isCopy}
        />
      ))}
    </Box>
  );

  return (
    <Box
      {...(moves ? marquee : {})}
      sx={{
        flex: 1,
        minWidth: 0,
        // Room for the lift and shadow on hover
        py: 1,
        my: -1,
        overflow: 'hidden',
        maskImage: moves ? edgeFade : undefined,
        WebkitMaskImage: moves ? edgeFade : undefined,
        ...(moves && {
          cursor: 'grab',
          '&:active': { cursor: 'grabbing' },
          // Sideways moves are the banner's; up and down still scroll the page
          touchAction: 'pan-y',
          userSelect: 'none',
          '& img': { WebkitUserDrag: 'none', pointerEvents: 'none' },
        }),
      }}
    >
      <Box
        ref={trackRef}
        sx={{ display: 'flex', width: 'max-content', willChange: 'transform' }}
      >
        {copy(false)}
        {moves && copy(true)}
      </Box>
    </Box>
  );
};

const BannerSkeleton = () => (
  <Box
    aria-hidden
    sx={{
      display: 'flex',
      gap: `${GAP}px`,
      flex: 1,
      minWidth: 0,
      overflow: 'hidden',
    }}
  >
    {[150, 170, 140, 160, 150, 170].map((width, i) => (
      <Skeleton
        key={i}
        variant="rounded"
        width={width}
        height={CARD_HEIGHT}
        sx={{ borderRadius: '18px', flexShrink: 0 }}
      />
    ))}
  </Box>
);

/**
 * "Top 10 writers on SubWire": the most liked writers, by the likes their
 * publications got from other readers, as a banner that drifts sideways,
 * each opening their page, with See more beside it. It keeps its space
 * while the search index and the likes load, so what is below doesn't jump
 * and the names don't change places when the likes arrive, and leaves itself
 * out when there are none.
 */
export const WritersOnSubWire = ({ sx }: { sx?: SxProps<Theme> }) => {
  const {
    snapshot: searchIndex,
    status,
    likes,
    isLoading: isLoadingLikes,
  } = useIndexLikes();
  const { isHidden } = useHiddenPublishers();
  const writerLikes = useMemo(
    () => (searchIndex && likes ? likesByWriter(searchIndex, likes) : null),
    [searchIndex, likes]
  );
  const writers = useMemo<TopWriter[]>(
    () =>
      rankedAuthors(searchIndex, writerLikes)
        .filter(({ author }) => !isHidden(author.name))
        .slice(0, TOP_WRITERS)
        .map(({ key, author }, index) => ({
          rank: index + 1,
          author,
          likes: writerLikes?.get(key)?.likes ?? 0,
        })),
    [searchIndex, writerLikes, isHidden]
  );
  // Without likes (their search failed), the most active writers
  const isReady = !!searchIndex && !isLoadingLikes;
  const shows = isReady ? writers.length > 0 : status !== 'error';
  if (!shows) return null;

  return (
    <Box sx={sx}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 1 }}>
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ fontWeight: 600 }}
        >
          Top 10 writers on SubWire
        </Typography>
        <WriterRankInfo size={15} />
      </Box>
      <Box
        sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1, sm: 1.5 } }}
      >
        {isReady ? <WritersBanner writers={writers} /> : <BannerSkeleton />}
        <SeeMoreWriters />
      </Box>
    </Box>
  );
};
