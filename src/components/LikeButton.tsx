import { Box, CircularProgress, IconButton, Typography } from '@mui/material';
import { Favorite, FavoriteBorder } from '@mui/icons-material';

const LIKE_COLOR = '#f91880';

interface LikeButtonProps {
  liked: boolean;
  count: number;
  /** First lookup still running: shows a spinner and hides the count */
  loading?: boolean;
  disabled?: boolean;
  /** Shown on hover when disabled, e.g. that only subscribers can like */
  disabledReason?: string;
  onClick: () => void;
  /** 'hero' sits on the cover image (white), 'bar' on the page background */
  variant: 'hero' | 'bar';
}

export const LikeButton = ({
  liked,
  count,
  loading = false,
  disabled = false,
  disabledReason,
  onClick,
  variant,
}: LikeButtonProps) => {
  const isHero = variant === 'hero';
  const isDisabled = disabled || loading;
  const label =
    (disabled && disabledReason) ||
    (liked ? 'Remove your like' : 'Like this article');

  const icon = loading ? (
    <CircularProgress size={24} sx={isHero ? { color: 'white' } : undefined} />
  ) : liked ? (
    <Favorite color={isHero ? undefined : 'error'} />
  ) : (
    <FavoriteBorder />
  );

  const heroSx = {
    color: liked ? LIKE_COLOR : 'white',
    bgcolor: liked ? 'rgba(249, 24, 128, 0.2)' : 'rgba(255, 255, 255, 0.1)',
    '&:hover': {
      bgcolor: liked ? 'rgba(249, 24, 128, 0.3)' : 'rgba(255, 255, 255, 0.2)',
    },
    '&:disabled': {
      color: liked ? LIKE_COLOR : 'white',
      opacity: 0.5,
      cursor: 'not-allowed',
    },
  };

  const barSx = liked
    ? {
        color: LIKE_COLOR,
        '&:disabled': { color: LIKE_COLOR, opacity: 0.6 },
      }
    : isDisabled
      ? { opacity: 0.5, cursor: 'not-allowed' }
      : {};

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: isHero ? 0.5 : 1 }}>
      {/* A disabled button gets no hover, so its reason sits on a wrapper */}
      <Box component="span" title={label} sx={{ display: 'inline-flex' }}>
        <IconButton
          onClick={onClick}
          disabled={isDisabled}
          size={isHero ? 'medium' : 'large'}
          aria-label="Like"
          aria-pressed={liked}
          aria-description={disabled ? disabledReason : undefined}
          sx={isHero ? heroSx : barSx}
        >
          {icon}
        </IconButton>
      </Box>
      {!loading && (
        <Typography
          variant="body2"
          aria-label={`${count} ${count === 1 ? 'like' : 'likes'}`}
          sx={
            isHero
              ? {
                  // On phones the hero row has no room; the bar shows the count
                  display: { xs: 'none', sm: 'block' },
                  color: 'white',
                  fontWeight: 600,
                  minWidth: '1ch',
                }
              : { color: liked ? LIKE_COLOR : 'text.secondary' }
          }
        >
          {count}
        </Typography>
      )}
    </Box>
  );
};
