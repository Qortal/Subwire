import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Button,
  CardActionArea,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  DeleteOutline as DeleteIcon,
  DeleteSweepOutlined as DeleteSweepIcon,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { showError, showSuccess } from 'qapp-core';
import {
  ArticleDraft,
  clearAllDrafts,
  deleteDraft,
  loadDrafts,
} from '../../utils/draftStorage';
import { HomeSection } from './HomeSection';
import { CoverBackdrop, HomeCard } from './CoverCard';
import {
  cardActionSx,
  cardCornerActionSx,
  focusFirstCardIfLost,
  sectionToolSx,
} from './cardActionSx';

const SHOWN_DRAFTS = 3;

// The drafts Home showed last, so coming back draws them at once: the page
// below them (Back returns to a place in the list) keeps its position
let shownDrafts: { userName: string; drafts: ArticleDraft[] } | null = null;
const NO_DRAFTS: ArticleDraft[] = [];

/**
 * The draft's cover as a data URL. The saved preview can be a blob URL that
 * no longer exists after a reload, so the saved image data comes first.
 */
const draftCoverUrl = (draft: ArticleDraft): string | null => {
  if (draft.coverImageData) {
    return `data:${draft.coverImageMimeType || 'image/webp'};base64,${draft.coverImageData}`;
  }
  return draft.coverImagePreview?.startsWith('data:')
    ? draft.coverImagePreview
    : null;
};

const draftTitle = (draft: ArticleDraft) => draft.title || 'Untitled Draft';

interface DraftCardProps {
  draft: ArticleDraft;
  onOpen: (draft: ArticleDraft) => void;
  onDelete: (draft: ArticleDraft) => void;
}

const DraftCard = ({ draft, onOpen, onDelete }: DraftCardProps) => {
  const cover = useMemo(() => draftCoverUrl(draft), [draft]);

  return (
    <HomeCard elevation={0}>
      {cover && <CoverBackdrop src={cover} />}
      <CardActionArea
        onClick={() => onOpen(draft)}
        sx={{ ...cardActionSx, p: 2.5, pr: 5 }}
      >
        <Box sx={{ display: 'flex', gap: 1, mb: 1, flexWrap: 'wrap' }}>
          <Chip
            label={draft.type === 'episode' ? 'Episode' : 'Essay'}
            size="small"
            variant="outlined"
          />
          {draft.isEdit && (
            <Chip
              label="Edit"
              size="small"
              color="warning"
              variant="outlined"
            />
          )}
        </Box>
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
          {draftTitle(draft)}
        </Typography>
        {draft.subtitle && (
          <Typography
            variant="body2"
            color="text.secondary"
            noWrap
            sx={{ mb: 1 }}
          >
            {draft.subtitle}
          </Typography>
        )}
        <Typography variant="caption" color="text.secondary">
          Last saved {formatDistanceToNow(draft.updatedAt, { addSuffix: true })}
        </Typography>
      </CardActionArea>
      <Tooltip title="Delete draft" arrow>
        <IconButton
          size="small"
          aria-label={`Delete draft "${draftTitle(draft)}"`}
          onClick={() => onDelete(draft)}
          sx={cardCornerActionSx}
        >
          <DeleteIcon fontSize="small" />
        </IconButton>
      </Tooltip>
    </HomeCard>
  );
};

/** What the confirm dialog is about: one draft, or all of them */
type PendingDelete = { draft: ArticleDraft } | { all: true; count: number };

interface DraftsPreviewSectionProps {
  userName: string;
}

export const DraftsPreviewSection = ({
  userName,
}: DraftsPreviewSectionProps) => {
  const navigate = useNavigate();
  const slotRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(() =>
    shownDrafts?.userName === userName ? shownDrafts : null
  );
  const drafts = loaded?.userName === userName ? loaded.drafts : NO_DRAFTS;
  const setDrafts = useCallback(
    (update: (prev: ArticleDraft[]) => ArticleDraft[]) =>
      setLoaded((prev) => ({
        userName,
        drafts: update(prev?.userName === userName ? prev.drafts : NO_DRAFTS),
      })),
    [userName]
  );
  useEffect(() => {
    if (loaded) shownDrafts = loaded;
  }, [loaded]);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(
    null
  );
  // Kept while the dialog closes, so its text doesn't change mid-animation
  const [dialogContent, setDialogContent] = useState<PendingDelete | null>(
    null
  );

  const reloadDrafts = useCallback(async () => {
    const userDrafts = await loadDrafts(userName);
    return [...userDrafts].sort((a, b) => b.updatedAt - a.updatedAt);
  }, [userName]);

  useEffect(() => {
    let cancelled = false;
    reloadDrafts().then((sorted) => {
      if (!cancelled) setDrafts(() => sorted);
    });
    return () => {
      cancelled = true;
    };
  }, [reloadDrafts, setDrafts]);

  const handleOpen = (draft: ArticleDraft) => {
    if (draft.isEdit && draft.originalIdentifier) {
      navigate(`/edit/${draft.userName}/${draft.originalIdentifier}`);
    } else {
      navigate(`/write/${draft.type}`, { state: { draftId: draft.id } });
    }
  };

  const askToDelete = (next: PendingDelete) => {
    setDialogContent(next);
    setPendingDelete(next);
  };

  const handleConfirmDelete = async () => {
    const target = pendingDelete;
    if (!target) return;
    setPendingDelete(null);
    // Optimistic: the cards go at once, and come back if saving fails
    try {
      if ('draft' in target) {
        setDrafts((prev) => prev.filter((d) => d.id !== target.draft.id));
        await deleteDraft(userName, target.draft.id);
        showSuccess('Draft deleted');
      } else {
        setDrafts(() => NO_DRAFTS);
        await clearAllDrafts(userName);
        showSuccess(
          target.count === 1
            ? 'Draft deleted'
            : `${target.count} drafts deleted`
        );
      }
    } catch {
      showError("Couldn't delete. Please try again.");
      const saved = await reloadDrafts();
      setDrafts(() => saved);
    }
  };

  const isAll = !!dialogContent && 'all' in dialogContent;
  const allCount =
    dialogContent && 'all' in dialogContent ? dialogContent.count : 0;

  return (
    // Stays mounted when the section is empty, so focus can find its place
    <div ref={slotRef}>
      {drafts.length > 0 && (
        <HomeSection
          title="Your drafts"
          subtitle="Keep working on what you started"
          actionLabel={
            drafts.length > SHOWN_DRAFTS
              ? `See all ${drafts.length} drafts`
              : undefined
          }
          onAction={() => navigate('/write')}
          secondaryAction={
            <Tooltip
              title={
                drafts.length === 1
                  ? 'Delete your draft saved on this device'
                  : `Delete all ${drafts.length} drafts saved on this device`
              }
              arrow
              describeChild
            >
              <Button
                size="small"
                color="inherit"
                startIcon={<DeleteSweepIcon fontSize="small" />}
                onClick={() => askToDelete({ all: true, count: drafts.length })}
                sx={sectionToolSx}
              >
                Clear all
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
            {drafts.slice(0, SHOWN_DRAFTS).map((draft) => (
              <DraftCard
                key={draft.id}
                draft={draft}
                onOpen={handleOpen}
                onDelete={(d) => askToDelete({ draft: d })}
              />
            ))}
          </Box>
        </HomeSection>
      )}
      <Dialog
        open={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        maxWidth="xs"
        fullWidth
        aria-labelledby="delete-drafts-title"
        aria-describedby="delete-drafts-description"
        // The button that opened the dialog may be gone by now
        slotProps={{
          transition: {
            onExited: (node: HTMLElement) =>
              focusFirstCardIfLost(gridRef, slotRef, node),
          },
        }}
      >
        <DialogTitle id="delete-drafts-title">
          {isAll
            ? allCount === 1
              ? 'Delete your draft?'
              : `Delete all ${allCount} drafts?`
            : 'Delete this draft?'}
        </DialogTitle>
        <DialogContent>
          <DialogContentText id="delete-drafts-description">
            {dialogContent && 'draft' in dialogContent
              ? `"${draftTitle(dialogContent.draft)}" will be removed from this device.`
              : `${allCount === 1 ? 'Your draft' : `All ${allCount} drafts`} saved on this device for ${userName} will be removed.`}{' '}
            This can't be undone.
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button
            autoFocus
            onClick={() => setPendingDelete(null)}
            sx={{ textTransform: 'none' }}
          >
            Cancel
          </Button>
          <Button
            onClick={handleConfirmDelete}
            color="error"
            variant="contained"
            startIcon={<DeleteIcon />}
            sx={{ textTransform: 'none', fontWeight: 600 }}
          >
            {isAll
              ? allCount === 1
                ? 'Delete draft'
                : `Delete ${allCount} drafts`
              : 'Delete draft'}
          </Button>
        </DialogActions>
      </Dialog>
    </div>
  );
};
