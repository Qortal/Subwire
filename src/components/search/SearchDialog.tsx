import { useCallback } from 'react';
import {
  Box,
  Dialog,
  IconButton,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { Close as CloseIcon } from '@mui/icons-material';
import { useAtom } from 'jotai';
import { searchDialogOpenAtom } from '../../state/global/search';
import { SearchBox } from './SearchBox';

/**
 * Search in a dialog: opened by "/" or Ctrl/Cmd+K where the page has no
 * search field, and by the search buttons on small screens and on the
 * article and profile pages. Full screen on phones.
 */
export function SearchDialog() {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const [open, setOpen] = useAtom(searchDialogOpenAtom);
  const close = useCallback(() => setOpen(false), [setOpen]);

  return (
    <Dialog
      open={open}
      onClose={close}
      fullScreen={fullScreen}
      fullWidth
      maxWidth="sm"
      aria-label="Search writers and publications"
      sx={{
        '& .MuiDialog-container': { alignItems: 'flex-start' },
        '& .MuiDialog-paper': fullScreen ? {} : { mt: '10vh' },
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, p: 2 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          {open && <SearchBox variant="dialog" autoFocus onDone={close} />}
        </Box>
        <IconButton aria-label="Close search" onClick={close} sx={{ mt: 0.5 }}>
          <CloseIcon />
        </IconButton>
      </Box>
    </Dialog>
  );
}
