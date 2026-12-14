import { useId, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Box,
  ButtonBase,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  List,
  ListItem,
  ListItemAvatar,
  ListItemButton,
  ListItemText,
  Tooltip,
  Typography,
} from '@mui/material';
import { Close } from '@mui/icons-material';
import { LazyAvatar } from './LazyAvatar';
import { avatarUrl } from '../utils/avatarUrl';

interface LikersAvatarsProps {
  /** Names that like the article, in the order to show them */
  names: string[];
  /** The current name, labelled "You" in the list */
  currentName?: string | null;
  /** Avatars shown before the rest is summed up as "+N" */
  max?: number;
  /** 'hero' sits on the cover image (white), 'bar' on the page background */
  variant: 'hero' | 'bar';
}

const initial = (name: string) => name.charAt(0).toUpperCase();

const summary = (names: string[], currentName?: string | null) => {
  const shown = names
    .slice(0, 2)
    .map((name) => (name === currentName ? 'you' : name));
  const rest = names.length - shown.length;
  if (rest === 0) return `Liked by ${shown.join(' and ')}`;
  return `Liked by ${shown.join(', ')} and ${rest} ${
    rest === 1 ? 'other' : 'others'
  }`;
};

/**
 * Small overlapping avatars of the names that like an article. Opens a
 * list of everyone who liked it, each linking to their author page.
 */
export const LikersAvatars = ({
  names,
  currentName,
  max = 6,
  variant,
}: LikersAvatarsProps) => {
  const [open, setOpen] = useState(false);
  const titleId = useId();

  if (names.length === 0) {
    // Close the list when the last like goes (e.g. a failed like), so it
    // does not reopen by itself when a like comes back
    if (open) setOpen(false);
    return null;
  }

  const isHero = variant === 'hero';
  // Show "+N" only when it hides at least two avatars
  const visible = names.length > max + 1 ? names.slice(0, max) : names;
  const surplus = names.length - visible.length;
  const size = isHero ? 28 : 30;
  const label = summary(names, currentName);

  const ringColor = isHero ? 'rgba(0, 0, 0, 0.55)' : 'background.paper';
  const avatarSx = {
    width: size,
    height: size,
    fontSize: size * 0.45,
    border: '2px solid',
    borderColor: ringColor,
    boxSizing: 'content-box',
    // Opaque behind images with transparent parts, so the overlapped avatar
    // or the cover does not show through
    '& .MuiAvatar-img': { bgcolor: isHero ? 'grey.800' : 'background.paper' },
  } as const;

  return (
    <>
      <Tooltip title={label}>
        <ButtonBase
          onClick={() => setOpen(true)}
          aria-label={`${label}. Show everyone who liked this article`}
          aria-haspopup="dialog"
          sx={{
            display: isHero ? { xs: 'none', md: 'inline-flex' } : 'inline-flex',
            alignItems: 'center',
            borderRadius: 999,
            p: 0.25,
            transition: 'opacity 0.2s ease',
            '&:hover': { opacity: 0.85 },
            '&.Mui-focusVisible': {
              outline: '2px solid',
              outlineColor: isHero ? 'white' : 'primary.main',
              outlineOffset: 2,
            },
          }}
        >
          {visible.map((name, index) => (
            <LazyAvatar
              key={name}
              src={avatarUrl(name)}
              alt=""
              aria-hidden
              sx={{
                ...avatarSx,
                ml: index === 0 ? 0 : -1,
                // The first (newest) avatar sits on top
                zIndex: visible.length - index,
              }}
            >
              {initial(name)}
            </LazyAvatar>
          ))}
          {surplus > 0 && (
            <Box
              aria-hidden
              sx={{
                ...avatarSx,
                ml: -1,
                minWidth: size,
                width: 'auto',
                px: 0.75,
                borderRadius: 999,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 12,
                fontWeight: 600,
                bgcolor: isHero
                  ? 'rgba(255, 255, 255, 0.2)'
                  : 'action.selected',
                color: isHero ? 'white' : 'text.secondary',
              }}
            >
              +{surplus}
            </Box>
          )}
        </ButtonBase>
      </Tooltip>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        fullWidth
        maxWidth="xs"
        scroll="paper"
        aria-labelledby={titleId}
      >
        <DialogTitle
          id={titleId}
          sx={{ display: 'flex', alignItems: 'center', gap: 1, pr: 1.5 }}
        >
          <Box component="span" sx={{ flex: 1 }}>
            Liked by{' '}
            <Typography
              component="span"
              variant="body2"
              color="text.secondary"
              sx={{ ml: 0.5 }}
            >
              {names.length}
            </Typography>
          </Box>
          <IconButton
            aria-label="Close"
            onClick={() => setOpen(false)}
            size="small"
          >
            <Close fontSize="small" />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ p: 0 }}>
          <List dense disablePadding>
            {names.map((name) => (
              <ListItem key={name} disablePadding>
                <ListItemButton
                  component={RouterLink}
                  to={`/author/${encodeURIComponent(name)}`}
                  onClick={() => setOpen(false)}
                  sx={{ px: 3, py: 1 }}
                >
                  <ListItemAvatar sx={{ minWidth: 52 }}>
                    <LazyAvatar src={avatarUrl(name)} alt="" aria-hidden>
                      {initial(name)}
                    </LazyAvatar>
                  </ListItemAvatar>
                  <ListItemText
                    primary={name}
                    secondary={name === currentName ? 'You' : undefined}
                    slotProps={{
                      primary: { fontWeight: 600, noWrap: true },
                    }}
                  />
                </ListItemButton>
              </ListItem>
            ))}
          </List>
        </DialogContent>
      </Dialog>
    </>
  );
};
