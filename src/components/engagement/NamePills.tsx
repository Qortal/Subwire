import { Box, Link, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { avatarUrl } from '../../utils/avatarUrl';
import { LazyAvatar } from '../LazyAvatar';

interface NamePillsProps {
  names: string[];
  /** Names shown before the rest are summed up as "and N more". */
  max: number;
  /** The reader's own name among them, shown as "You". */
  you?: string | null;
  /** What the list is, for screen readers. */
  label?: string;
}

/** Names as small pills (avatar and name), each opening the author's page. */
export function NamePills({ names, max, you = null, label }: NamePillsProps) {
  // "and 1 more" would hide a single name: show it instead.
  const shown = names.length > max + 1 ? names.slice(0, max) : names;
  const more = names.length - shown.length;

  return (
    <Box
      component="ul"
      aria-label={label}
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 0.75,
        m: 0,
        p: 0,
        listStyle: 'none',
      }}
    >
      {shown.map((name) => (
        <Box component="li" key={name} sx={{ display: 'flex', minWidth: 0 }}>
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
      {more > 0 && (
        <Typography
          component="li"
          variant="caption"
          color="text.secondary"
          sx={{ px: 0.25, whiteSpace: 'nowrap' }}
        >
          and {more} more
        </Typography>
      )}
    </Box>
  );
}
