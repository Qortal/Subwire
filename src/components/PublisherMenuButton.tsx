import { MouseEvent, SyntheticEvent, useId, useState } from 'react';
import { useAtomValue } from 'jotai';
import { useGlobal } from 'qapp-core';
import {
  Box,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  SxProps,
  Theme,
  Tooltip,
} from '@mui/material';
import {
  MoreHoriz as MoreIcon,
  VisibilityOffOutlined as HideIcon,
  VisibilityOutlined as ShowIcon,
} from '@mui/icons-material';
import { useHiddenPublishers } from '../hooks/useHiddenPublishers';
import { userNamesAtom } from '../state/global/userNames';

interface PublisherMenuButtonProps {
  name: string;
  /** Places the button (the wrapper is what gets positioned) */
  wrapperSx?: SxProps<Theme>;
  buttonSx?: SxProps<Theme>;
  size?: 'small' | 'medium' | 'large';
  /** Which edge of the button the menu lines up with */
  menuAlign?: 'left' | 'right';
  className?: string;
}

// Inside a clickable card: clicks and keys here must not open the article.
// React events from the menu's portal bubble through here too.
const stop = (event: SyntheticEvent) => event.stopPropagation();

/**
 * A small "More" menu for a publisher with "Hide <name>" (or "Unhide").
 * Not shown without an account, or for the account's own names.
 */
export const PublisherMenuButton = ({
  name,
  wrapperSx,
  buttonSx,
  size = 'small',
  menuAlign = 'right',
  className,
}: PublisherMenuButtonProps) => {
  const { auth } = useGlobal();
  const ownNames = useAtomValue(userNamesAtom);
  const { isHidden, hide, unhide, canHide } = useHiddenPublishers();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const menuId = useId();
  const buttonId = useId();

  const lower = name.toLowerCase();
  const isOwn =
    auth?.name?.toLowerCase() === lower ||
    ownNames.some((own) => own.toLowerCase() === lower);
  if (!canHide || !name || isOwn) return null;

  const hidden = isHidden(name);
  const open = Boolean(anchorEl);

  const handleToggle = () => {
    setAnchorEl(null);
    if (hidden) unhide(name);
    else hide(name);
  };

  return (
    <Box
      component="span"
      className={className}
      onClick={stop}
      onKeyDown={stop}
      onMouseDown={stop}
      sx={wrapperSx}
    >
      <Tooltip title="More options">
        <IconButton
          id={buttonId}
          size={size}
          aria-label={`More options for ${name}`}
          aria-haspopup="menu"
          aria-controls={open ? menuId : undefined}
          aria-expanded={open || undefined}
          onClick={(event: MouseEvent<HTMLElement>) =>
            setAnchorEl(event.currentTarget)
          }
          sx={buttonSx}
        >
          <MoreIcon fontSize={size === 'large' ? 'medium' : 'small'} />
        </IconButton>
      </Tooltip>
      <Menu
        id={menuId}
        anchorEl={anchorEl}
        open={open}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: menuAlign }}
        transformOrigin={{ vertical: 'top', horizontal: menuAlign }}
        slotProps={{ list: { 'aria-labelledby': buttonId, dense: true } }}
      >
        <MenuItem onClick={handleToggle} sx={{ maxWidth: 320 }}>
          <ListItemIcon>
            {hidden ? (
              <ShowIcon fontSize="small" />
            ) : (
              <HideIcon fontSize="small" />
            )}
          </ListItemIcon>
          <ListItemText
            primary={hidden ? `Unhide ${name}` : `Hide ${name}`}
            secondary={
              hidden
                ? 'Show their publications in your feeds again'
                : "Their publications won't show in Discover, Home or search"
            }
            slotProps={{
              primary: { noWrap: true },
              secondary: { sx: { whiteSpace: 'normal' } },
            }}
          />
        </MenuItem>
      </Menu>
    </Box>
  );
};
