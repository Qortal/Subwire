import { Box, Link, Skeleton, Typography } from '@mui/material';
import { Favorite as LikeIcon } from '@mui/icons-material';
import { Link as RouterLink } from 'react-router-dom';
import { useCardLikers } from '../../hooks/useCardLikers';
import { avatarUrl } from '../../utils/avatarUrl';
import { LazyAvatar } from '../LazyAvatar';
import { PreviewHeading } from './EngagementPreview';

// The like colour of the article page's heart.
const LIKE_COLOR = '#f91880';
// Names shown before the rest are summed up as "and N more".
const MAX_SHOWN = 8;

interface LikersPreviewProps {
  articleIdentifier: string;
  titleId: string;
}

/** "Liked by": who liked an article, newest first, each opening their page. */
export function LikersPreview({
  articleIdentifier,
  titleId,
}: LikersPreviewProps) {
  const { isReady, total, names, you } = useCardLikers(articleIdentifier);
  // "and 1 more" would hide a single name: show it instead.
  const shown =
    names.length > MAX_SHOWN + 1 ? names.slice(0, MAX_SHOWN) : names;
  const more = names.length - shown.length;

  return (
    <>
      <PreviewHeading
        id={titleId}
        icon={<LikeIcon />}
        iconColor={LIKE_COLOR}
        detail={isReady && total > 0 ? total : undefined}
      >
        Liked by
      </PreviewHeading>
      {!isReady ? (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
          {[84, 64, 104].map((width) => (
            <Skeleton
              key={width}
              variant="rounded"
              width={width}
              height={24}
              sx={{ borderRadius: 999 }}
            />
          ))}
        </Box>
      ) : names.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          No likes yet.
        </Typography>
      ) : (
        <Box
          component="ul"
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 0.75,
            m: 0,
            p: 0,
            listStyle: 'none',
          }}
        >
          {shown.map((name) => (
            <Box
              component="li"
              key={name}
              sx={{ display: 'flex', minWidth: 0 }}
            >
              <Link
                component={RouterLink}
                to={`/author/${encodeURIComponent(name)}`}
                underline="none"
                title={name === you ? name : undefined}
                sx={(theme) => ({
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.75,
                  minWidth: 0,
                  maxWidth: '100%',
                  py: '2px',
                  pl: '2px',
                  pr: 1.25,
                  borderRadius: 999,
                  bgcolor:
                    theme.palette.mode === 'dark'
                      ? 'rgba(255, 255, 255, 0.07)'
                      : 'rgba(0, 0, 0, 0.045)',
                  color: 'text.primary',
                  fontSize: '0.8125rem',
                  fontWeight: 500,
                  lineHeight: '20px',
                  transition: 'background-color 120ms ease, color 120ms ease',
                  '&:hover': {
                    bgcolor: 'action.selected',
                    color: 'primary.main',
                  },
                  '&:focus-visible': {
                    outline: `2px solid ${theme.palette.primary.main}`,
                    outlineOffset: 1,
                  },
                  '@media (prefers-reduced-motion: reduce)': {
                    transition: 'none',
                  },
                })}
              >
                <LazyAvatar
                  src={avatarUrl(name)}
                  alt=""
                  aria-hidden
                  sx={{ width: 20, height: 20, fontSize: 11 }}
                >
                  {name.charAt(0).toUpperCase()}
                </LazyAvatar>
                <Box
                  component="span"
                  sx={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {name === you ? 'You' : name}
                </Box>
              </Link>
            </Box>
          ))}
        </Box>
      )}
      {more > 0 && (
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ display: 'block', mt: 1 }}
        >
          and {more} more
        </Typography>
      )}
    </>
  );
}
