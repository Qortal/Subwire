import { useState } from 'react';
import { styled } from '@mui/material/styles';
import {
  Box,
  Card,
  CardActionArea,
  IconButton,
  LinearProgress,
  Tooltip,
  Typography,
} from '@mui/material';
import { Close as CloseIcon } from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import {
  RecentlyReadEntry,
  loadRecentlyRead,
  removeRecentlyRead,
} from '../../utils/recentlyRead';
import { HomeSection } from './HomeSection';
import { cardActionSx } from './cardActionSx';

const SHOWN_ENTRIES = 3;

const ReadingCard = styled(Card)(({ theme }) => ({
  position: 'relative',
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

const progressLabel = (progress?: number) => {
  if (progress === undefined || progress < 0.02) return 'Not started yet';
  if (progress >= 0.98) return 'Finished';
  return `${Math.round(progress * 100)}% read`;
};

export const ContinueReadingSection = () => {
  const navigate = useNavigate();
  const [entries, setEntries] = useState<RecentlyReadEntry[]>(() =>
    loadRecentlyRead()
  );

  if (entries.length === 0) return null;

  const handleOpen = (entry: RecentlyReadEntry) => {
    navigate(`/publication/${entry.name}/${entry.identifier}`, {
      state: { from: '/', resumeReading: true },
    });
  };

  const handleRemove = (entry: RecentlyReadEntry) => {
    removeRecentlyRead(entry.name, entry.identifier);
    setEntries(loadRecentlyRead());
  };

  return (
    <HomeSection title="Continue reading" subtitle="Pick up where you left off">
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
          gap: 2,
        }}
      >
        {entries.slice(0, SHOWN_ENTRIES).map((entry) => {
          const progress = entry.progress ?? 0;
          return (
            <ReadingCard
              key={`${entry.name}/${entry.identifier}`}
              elevation={0}
            >
              <CardActionArea
                onClick={() => handleOpen(entry)}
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
                  {entry.title || 'Untitled publication'}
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
                  aria-label="Remove from this list"
                  onClick={() => handleRemove(entry)}
                  sx={{ position: 'absolute', top: 8, right: 8 }}
                >
                  <CloseIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            </ReadingCard>
          );
        })}
      </Box>
    </HomeSection>
  );
};
