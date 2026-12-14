import { useEffect, useMemo, useState } from 'react';
import { Box, CardActionArea, Chip, Typography } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { ArticleDraft, loadDrafts } from '../../utils/draftStorage';
import { HomeSection } from './HomeSection';
import { CoverBackdrop, HomeCard } from './CoverCard';
import { cardActionSx } from './cardActionSx';

const SHOWN_DRAFTS = 3;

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

interface DraftCardProps {
  draft: ArticleDraft;
  onOpen: (draft: ArticleDraft) => void;
}

const DraftCard = ({ draft, onOpen }: DraftCardProps) => {
  const cover = useMemo(() => draftCoverUrl(draft), [draft]);

  return (
    <HomeCard elevation={0}>
      {cover && <CoverBackdrop src={cover} />}
      <CardActionArea
        onClick={() => onOpen(draft)}
        sx={{ ...cardActionSx, p: 2.5 }}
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
          {draft.title || 'Untitled Draft'}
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
    </HomeCard>
  );
};

interface DraftsPreviewSectionProps {
  userName: string;
}

export const DraftsPreviewSection = ({
  userName,
}: DraftsPreviewSectionProps) => {
  const navigate = useNavigate();
  const [drafts, setDrafts] = useState<ArticleDraft[]>([]);

  useEffect(() => {
    let cancelled = false;
    loadDrafts(userName).then((userDrafts) => {
      if (cancelled) return;
      setDrafts([...userDrafts].sort((a, b) => b.updatedAt - a.updatedAt));
    });
    return () => {
      cancelled = true;
    };
  }, [userName]);

  if (drafts.length === 0) return null;

  const handleOpen = (draft: ArticleDraft) => {
    if (draft.isEdit && draft.originalIdentifier) {
      navigate(`/edit/${draft.userName}/${draft.originalIdentifier}`);
    } else {
      navigate(`/write/${draft.type}`, { state: { draftId: draft.id } });
    }
  };

  return (
    <HomeSection
      title="Your drafts"
      subtitle="Keep working on what you started"
      actionLabel={
        drafts.length > SHOWN_DRAFTS
          ? `See all ${drafts.length} drafts`
          : undefined
      }
      onAction={() => navigate('/write')}
    >
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
          gap: 2,
        }}
      >
        {drafts.slice(0, SHOWN_DRAFTS).map((draft) => (
          <DraftCard key={draft.id} draft={draft} onOpen={handleOpen} />
        ))}
      </Box>
    </HomeSection>
  );
};
