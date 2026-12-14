import { useEffect, useState } from 'react';
import { styled } from '@mui/material/styles';
import { Box, Card, CardActionArea, Chip, Typography } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { ArticleDraft, loadDrafts } from '../../utils/draftStorage';
import { HomeSection } from './HomeSection';
import { cardActionSx } from './cardActionSx';

const SHOWN_DRAFTS = 3;

const DraftCard = styled(Card)(({ theme }) => ({
  height: '100%',
  border: `1px solid ${theme.palette.divider}`,
  borderRadius: 12,
  backgroundColor: theme.palette.background.paper,
  transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
  '&:hover': {
    borderColor: theme.palette.primary.main,
    transform: 'translateY(-2px)',
    boxShadow:
      theme.palette.mode === 'light'
        ? '0 8px 16px rgba(0, 0, 0, 0.08)'
        : '0 8px 16px rgba(0, 0, 0, 0.5)',
  },
}));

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
          <DraftCard key={draft.id} elevation={0}>
            <CardActionArea
              onClick={() => handleOpen(draft)}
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
                Last saved{' '}
                {formatDistanceToNow(draft.updatedAt, { addSuffix: true })}
              </Typography>
            </CardActionArea>
          </DraftCard>
        ))}
      </Box>
    </HomeSection>
  );
};
