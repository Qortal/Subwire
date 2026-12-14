import { RefObject, useEffect, useRef, useState } from 'react';
import {
  Box,
  Button,
  CardActionArea,
  IconButton,
  LinearProgress,
  Snackbar,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  ClearAll as ClearAllIcon,
  Close as CloseIcon,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import {
  RecentlyReadEntry,
  clearRecentlyRead,
  loadRecentlyRead,
  removeRecentlyRead,
  restoreRecentlyRead,
} from '../../utils/recentlyRead';
import {
  getCachedArticleCover,
  loadArticleCover,
} from '../../utils/articleCover';
import { useNearViewport } from '../../hooks/useNearViewport';
import { HomeSection } from './HomeSection';
import { CoverBackdrop, HomeCard } from './CoverCard';
import {
  cardActionSx,
  cardCornerActionSx,
  focusFirstCardIfLost,
  sectionToolSx,
} from './cardActionSx';

const SHOWN_ENTRIES = 3;

const progressLabel = (progress?: number) => {
  if (progress === undefined || progress < 0.02) return 'Not started yet';
  if (progress >= 0.98) return 'Finished';
  return `${Math.round(progress * 100)}% read`;
};

/** Loads a publication's cover once its card is close to the screen */
const useEntryCover = (
  ref: RefObject<HTMLElement | null>,
  entry: RecentlyReadEntry
) => {
  const [cover, setCover] = useState(() =>
    getCachedArticleCover(entry.name, entry.identifier)
  );
  const isNear = useNearViewport(ref, cover === undefined);

  useEffect(() => {
    if (!isNear || cover !== undefined) return;
    let cancelled = false;
    loadArticleCover(entry.name, entry.identifier).then((url) => {
      if (!cancelled) setCover(url);
    });
    return () => {
      cancelled = true;
    };
  }, [isNear, cover, entry.name, entry.identifier]);

  return cover ?? null;
};

interface ReadingCardProps {
  entry: RecentlyReadEntry;
  onOpen: (entry: RecentlyReadEntry) => void;
  onRemove: (entry: RecentlyReadEntry) => void;
}

const ReadingCard = ({ entry, onOpen, onRemove }: ReadingCardProps) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const cover = useEntryCover(cardRef, entry);
  const progress = entry.progress ?? 0;
  const title = entry.title || 'Untitled publication';

  return (
    <HomeCard ref={cardRef} elevation={0}>
      {cover && <CoverBackdrop src={cover} />}
      <CardActionArea
        onClick={() => onOpen(entry)}
        sx={{ ...cardActionSx, p: 2.5, pr: 5 }}
      >
        <Typography
          variant="subtitle1"
          fontWeight={700}
          sx={{
            lineHeight: 1.35,
            mb: 0.5,
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
            wordBreak: 'break-word',
          }}
        >
          {title}
        </Typography>
        <Typography
          variant="body2"
          color="text.secondary"
          noWrap
          sx={{ mb: 2 }}
        >
          by {entry.name}
        </Typography>
        <LinearProgress
          variant="determinate"
          value={Math.min(100, Math.max(0, progress * 100))}
          aria-label="Reading progress"
          sx={{ height: 6, borderRadius: 3, mb: 1 }}
        />
        <Typography variant="caption" color="text.secondary">
          {progressLabel(entry.progress)} · Opened{' '}
          {formatDistanceToNow(entry.ts, { addSuffix: true })}
        </Typography>
      </CardActionArea>
      <Tooltip title="Remove from this list" arrow>
        <IconButton
          size="small"
          aria-label={`Remove "${title}" from Continue reading`}
          onClick={() => onRemove(entry)}
          sx={cardCornerActionSx}
        >
          <CloseIcon fontSize="small" />
        </IconButton>
      </Tooltip>
    </HomeCard>
  );
};

interface UndoState {
  /** Changes with each action, so the snackbar and its timer start over */
  id: number;
  /** How many cards were removed one by one; 0 after Clear */
  removed: number;
  /** The list before the first action in this run, so Undo restores all */
  previous: RecentlyReadEntry[];
}

const undoMessage = ({ removed }: UndoState) => {
  if (removed === 0) return 'Continue reading cleared';
  if (removed === 1) return 'Removed from Continue reading';
  return `${removed} removed from Continue reading`;
};

export const ContinueReadingSection = () => {
  const navigate = useNavigate();
  const gridRef = useRef<HTMLDivElement>(null);
  const [entries, setEntries] = useState<RecentlyReadEntry[]>(() =>
    loadRecentlyRead()
  );
  // Kept while the snackbar closes, so its text doesn't change mid-animation
  const [undo, setUndo] = useState<UndoState | null>(null);
  const [undoOpen, setUndoOpen] = useState(false);

  const startUndo = (removedOne: boolean) => {
    const run = undoOpen ? undo : null;
    setUndo({
      id: (undo?.id ?? 0) + 1,
      removed: removedOne ? (run && run.removed > 0 ? run.removed + 1 : 1) : 0,
      previous: run?.previous ?? entries,
    });
    setUndoOpen(true);
  };

  const handleOpen = (entry: RecentlyReadEntry) => {
    navigate(`/publication/${entry.name}/${entry.identifier}`, {
      state: { from: '/', resumeReading: true },
    });
  };

  const handleRemove = (entry: RecentlyReadEntry) => {
    startUndo(true);
    removeRecentlyRead(entry.name, entry.identifier);
    setEntries(loadRecentlyRead());
    focusFirstCardIfLost(gridRef);
  };

  const handleClear = () => {
    startUndo(false);
    clearRecentlyRead();
    setEntries([]);
  };

  const handleUndo = () => {
    if (!undo || !undoOpen) return;
    restoreRecentlyRead(undo.previous);
    setEntries(loadRecentlyRead());
    setUndoOpen(false);
  };

  const handleSnackbarClose = (_: unknown, reason?: string) => {
    if (reason === 'clickaway') return;
    setUndoOpen(false);
  };

  return (
    <>
      {entries.length > 0 && (
        <HomeSection
          title="Continue reading"
          subtitle="Pick up where you left off"
          secondaryAction={
            <Tooltip
              title="Forget all recently opened publications"
              arrow
              describeChild
            >
              <Button
                size="small"
                color="inherit"
                startIcon={<ClearAllIcon fontSize="small" />}
                onClick={handleClear}
                aria-label="Clear Continue reading"
                sx={sectionToolSx}
              >
                Clear
              </Button>
            </Tooltip>
          }
        >
          <Box
            ref={gridRef}
            sx={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
              gap: 2,
            }}
          >
            {entries.slice(0, SHOWN_ENTRIES).map((entry) => (
              <ReadingCard
                key={`${entry.name}/${entry.identifier}`}
                entry={entry}
                onOpen={handleOpen}
                onRemove={handleRemove}
              />
            ))}
          </Box>
        </HomeSection>
      )}
      <Snackbar
        key={undo?.id}
        open={undoOpen}
        autoHideDuration={6000}
        onClose={handleSnackbarClose}
        message={undo ? undoMessage(undo) : undefined}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        action={
          <>
            <Button color="primary" size="small" onClick={handleUndo}>
              Undo
            </Button>
            <IconButton
              size="small"
              color="inherit"
              aria-label="Dismiss"
              onClick={() => setUndoOpen(false)}
            >
              <CloseIcon fontSize="small" />
            </IconButton>
          </>
        }
      />
    </>
  );
};
