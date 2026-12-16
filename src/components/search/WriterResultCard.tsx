import { memo, ReactNode, useEffect, useMemo, useState } from 'react';
import { styled, SxProps, Theme } from '@mui/material/styles';
import { Avatar, Box, Chip, Typography } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { useFetchProfile } from '../../hooks/useFetchProfile';
import { LazyAvatar } from '../LazyAvatar';
import { AuthorStats } from '../../utils/searchIndex';
import {
  WriterHit,
  avatarUrl,
  fetchAvatarNames,
  writerSummary,
} from '../../utils/searchWriters';

const WriterResultItem = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.spacing(2),
  padding: theme.spacing(2),
  borderRadius: '12px',
  cursor: 'pointer',
  transition: 'all 0.2s ease',
  border: `1px solid ${theme.palette.divider}`,
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.05)'
      : 'rgba(0, 0, 0, 0.02)',
  '&:hover': {
    backgroundColor:
      theme.palette.mode === 'dark'
        ? 'rgba(29, 155, 240, 0.1)'
        : 'rgba(29, 155, 240, 0.05)',
    borderColor: theme.palette.primary.main,
    transform: 'translateX(4px)',
  },
}));

interface WriterResultCardProps {
  hit: WriterHit;
  hasAvatar: boolean;
  onClick: () => void;
}

export const WriterResultCard = memo(function WriterResultCard({
  hit,
  hasAvatar,
  onClick,
}: WriterResultCardProps) {
  // Bios live in SubWire profiles: don't look them up for other names.
  const { profile } = useFetchProfile(hit.hasProfile ? hit.name : '');
  const known = hit.isAuthor || hit.hasProfile;

  return (
    <WriterResultItem
      role="link"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onClick();
      }}
    >
      <Box
        sx={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}
      >
        <LazyAvatar
          src={hasAvatar ? avatarUrl(hit.name) : undefined}
          alt=""
          sx={{ width: 48, height: 48 }}
        >
          {hit.name.charAt(0).toUpperCase()}
        </LazyAvatar>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="body1" fontWeight={700} noWrap>
            {hit.name}
          </Typography>
          <Typography
            variant="body2"
            sx={{ color: known ? 'text.secondary' : 'text.disabled' }}
          >
            {writerSummary(hit)}
          </Typography>
          {profile?.bio && (
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{
                mt: 0.5,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
              }}
            >
              {profile.bio}
            </Typography>
          )}
        </Box>
      </Box>
      {hit.isYou && (
        <Typography
          variant="caption"
          sx={{
            backgroundColor: (theme) => theme.palette.primary.main,
            color: '#fff',
            padding: '4px 12px',
            borderRadius: '12px',
            fontWeight: 600,
            flexShrink: 0,
          }}
        >
          You
        </Typography>
      )}
    </WriterResultItem>
  );
});

/** Avatar chips linking to writers' profiles. */
export function WriterChips({
  authors,
  rowSx,
  trailing,
}: {
  authors: AuthorStats[];
  /** Added to the row's style, e.g. one row that scrolls on phones */
  rowSx?: SxProps<Theme>;
  /** Shown after the last chip, e.g. a See more link */
  trailing?: ReactNode;
}) {
  const navigate = useNavigate();
  const [avatarNames, setAvatarNames] = useState<Set<string>>(new Set());
  const key = useMemo(() => authors.map((a) => a.name).join('\n'), [authors]);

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

  if (authors.length === 0) return null;
  return (
    <Box
      sx={[
        { display: 'flex', flexWrap: 'wrap', gap: 1 },
        ...(Array.isArray(rowSx) ? rowSx : [rowSx]),
      ]}
    >
      {authors.map((a) => (
        <Chip
          key={a.name}
          clickable
          variant="outlined"
          onClick={() => navigate(`/author/${encodeURIComponent(a.name)}`)}
          avatar={
            <Avatar
              src={avatarNames.has(a.name) ? avatarUrl(a.name) : undefined}
              alt=""
            >
              {a.name.charAt(0).toUpperCase()}
            </Avatar>
          }
          label={a.name}
          sx={{ fontWeight: 500 }}
        />
      ))}
      {trailing}
    </Box>
  );
}
