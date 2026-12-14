import { RefObject, useEffect, useRef, useState } from 'react';
import {
  Box,
  Button,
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
  getArticlePreview,
  getCachedArticleCover,
  loadArticleCover,
} from '../../utils/articleCover';
import { articlePath } from '../../utils/articlePath';
import { classify, type PubKind } from '../../utils/searchIndex';
import { useNearViewport } from '../../hooks/useNearViewport';
import { useIndexPrefixes } from '../../hooks/useIndexPrefixes';
import { HomeSection } from './HomeSection';
import { coverControlSx } from './coverWindowSx';
import { cardRowSx } from './cardGrid';
import { MetaText, PublicationCard } from './PublicationCard';
import { kindLabel } from './cardData';
import {
  cardCornerRevealSx,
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
  /** Essay or episode, once the identifier prefixes are known */
  kind: PubKind | null;
  onOpen: (entry: RecentlyReadEntry) => void;
  /** fromKeyboard: activated with Enter or Space, not a pointer */
  onRemove: (entry: RecentlyReadEntry, fromKeyboard: boolean) => void;
}

/** The reading progress, where the other cards show their counts */
const ReadingProgress = ({ progress }: { progress?: number }) => (
  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, height: 20 }}>
    <LinearProgress
      variant="determinate"
      value={Math.min(100, Math.max(0, (progress ?? 0) * 100))}
      aria-label="Reading progress"
      sx={{ flex: 1, height: 6, borderRadius: 3 }}
    />
    <Typography variant="caption" color="text.secondary" noWrap>
      {progressLabel(progress)}
    </Typography>
  </Box>
);

const ReadingCard = ({ entry, kind, onOpen, onRemove }: ReadingCardProps) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const cover = useEntryCover(cardRef, entry);
  const title = entry.title || 'Untitled publication';
  const opened = formatDistanceToNow(entry.ts, { addSuffix: true });

  return (
    <PublicationCard
      cardRef={cardRef}
      coverSrc={cover}
      meta={
        <MetaText>
          {kind ? `${kindLabel(kind)} · opened ${opened}` : `Opened ${opened}`}
        </MetaText>
      }
      title={title}
      // Read after the cover, so it shows once the publication has loaded
      subtitle={getArticlePreview(entry.name, entry.identifier)}
      name={entry.name}
      onOpen={() => onOpen(entry)}
      footer={<ReadingProgress progress={entry.progress} />}
      corner={
        <Tooltip title="Remove from this list" arrow>
          <IconButton
            size="small"
            aria-label={`Remove "${title}" from Continue reading`}
            onClick={(event) => onRemove(entry, event.detail === 0)}
            sx={{ ...cardCornerRevealSx, ...coverControlSx }}
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      }
    />
  );
};

interface UndoState {
  /** Changes with each action, so the snackbar and its timer start over */
  id: number;
  /** How many cards were removed one by one; 0 after Clear */
  removed: number;
  /** The list before the first action in this run, so Undo restores all */
  previous: RecentlyReadEntry[];
  /**
   * The section went while the keyboard was in it, so focus moves to Undo.
   * Not after a click: focus inside the snackbar holds it open.
   */
  focusUndo: boolean;
}

const undoMessage = ({ removed }: UndoState) => {
  if (removed === 0) return 'Continue reading cleared';
  if (removed === 1) return 'Removed from Continue reading';
  return `${removed} removed from Continue reading`;
};

export const ContinueReadingSection = () => {
  const navigate = useNavigate();
  const prefixes = useIndexPrefixes();
  const slotRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLUListElement>(null);
  const snackbarRef = useRef<HTMLDivElement>(null);
  const undoButtonRef = useRef<HTMLButtonElement>(null);
  const [entries, setEntries] = useState<RecentlyReadEntry[]>(() =>
    loadRecentlyRead()
  );
  // Kept while the snackbar closes, so its text doesn't change mid-animation
  const [undo, setUndo] = useState<UndoState | null>(null);
  const [undoOpen, setUndoOpen] = useState(false);
  // The snackbar doesn't hide itself while a keyboard user is on its buttons
  const [undoHasFocus, setUndoHasFocus] = useState(false);

  const startUndo = (removedOne: boolean, focusUndo: boolean) => {
    const run = undoOpen ? undo : null;
    setUndo({
      id: (undo?.id ?? 0) + 1,
      removed: removedOne ? (run && run.removed > 0 ? run.removed + 1 : 1) : 0,
      previous: run?.previous ?? entries,
      focusUndo,
    });
    setUndoOpen(true);
    setUndoHasFocus(false);
  };

  useEffect(() => {
    if (undoOpen && undo?.focusUndo) undoButtonRef.current?.focus();
  }, [undo, undoOpen]);

  const handleOpen = (entry: RecentlyReadEntry) => {
    navigate(articlePath(entry.name, entry.identifier), {
      state: { from: '/', resumeReading: true },
    });
  };

  const handleRemove = (entry: RecentlyReadEntry, fromKeyboard: boolean) => {
    removeRecentlyRead(entry.name, entry.identifier);
    const remaining = loadRecentlyRead();
    // With no cards left the section goes, so Undo gets the focus instead
    startUndo(true, fromKeyboard && remaining.length === 0);
    setEntries(remaining);
    if (remaining.length > 0) focusFirstCardIfLost(gridRef, slotRef);
  };

  const handleClear = (event: { detail: number }) => {
    // A click from Enter or Space has no click count
    startUndo(false, event.detail === 0);
    clearRecentlyRead();
    setEntries([]);
  };

  const handleUndo = () => {
    if (!undo || !undoOpen) return;
    restoreRecentlyRead(undo.previous);
    setEntries(loadRecentlyRead());
    setUndoOpen(false);
    focusFirstCardIfLost(gridRef, slotRef, snackbarRef.current);
  };

  const handleSnackbarClose = (_: unknown, reason?: string) => {
    if (reason === 'clickaway') return;
    setUndoOpen(false);
  };

  return (
    // Stays mounted when the section is empty, so focus can find its place
    <div ref={slotRef}>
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
            component="ul"
            role="list"
            aria-label="Recently opened publications"
            sx={cardRowSx}
          >
            {entries.slice(0, SHOWN_ENTRIES).map((entry) => (
              <li key={`${entry.name}/${entry.identifier}`}>
                <ReadingCard
                  entry={entry}
                  kind={
                    prefixes
                      ? (classify(entry.identifier, prefixes)?.kind ?? null)
                      : null
                  }
                  onOpen={handleOpen}
                  onRemove={handleRemove}
                />
              </li>
            ))}
          </Box>
        </HomeSection>
      )}
      <Snackbar
        ref={snackbarRef}
        key={undo?.id}
        open={undoOpen}
        autoHideDuration={undoHasFocus ? null : 6000}
        onClose={handleSnackbarClose}
        // Only keyboard focus holds it open; after a click it hides as usual
        onFocus={(event) =>
          setUndoHasFocus(event.target.matches(':focus-visible'))
        }
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setUndoHasFocus(false);
          }
        }}
        message={undo ? undoMessage(undo) : undefined}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        slotProps={{
          transition: {
            onExited: () => {
              setUndoHasFocus(false);
              focusFirstCardIfLost(gridRef, slotRef, snackbarRef.current);
            },
          },
        }}
        action={
          <>
            <Button
              ref={undoButtonRef}
              color="primary"
              size="small"
              onClick={handleUndo}
            >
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
    </div>
  );
};
