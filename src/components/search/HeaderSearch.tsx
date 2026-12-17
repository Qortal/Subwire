import { Box, IconButton, Tooltip } from '@mui/material';
import { Search as SearchIcon } from '@mui/icons-material';
import { useLocation } from 'react-router-dom';
import { useGlobal } from 'qapp-core';
import { useIsAccountLoading } from '../../hooks/useAccountStatus';
import { focusVisibleSearchInput } from '../../hooks/useSearchShortcut';
import { openSearchDialog } from '../../state/global/search';
import { SearchBox } from './SearchBox';

/**
 * Discover, the results page and Home for readers with a name have their own
 * big field. Home counts while the account loads, as it mostly turns out to
 * have one, so the header doesn't show a field and then take it away.
 */
function usePageHasSearchField(): boolean {
  const { pathname } = useLocation();
  const { auth } = useGlobal();
  const isAccountLoading = useIsAccountLoading();
  if (pathname === '/') return isAccountLoading || !!auth?.name;
  return pathname === '/discover' || pathname === '/search';
}

/** The header search field (md and up, except where the page has its own). */
export function HeaderSearchField() {
  const pageHasField = usePageHasSearchField();
  if (pageHasField) return null;
  return (
    <Box
      sx={{
        flex: 1,
        display: { xs: 'none', md: 'flex' },
        justifyContent: 'center',
        mx: 2,
        minWidth: 0,
      }}
    >
      <SearchBox variant="header" />
    </Box>
  );
}

/**
 * Search icon for small screens (opens the dialog), and on pages with their
 * own field (focuses it), so there are never two live fields.
 */
export function HeaderSearchButton() {
  const pageHasField = usePageHasSearchField();
  return (
    <Tooltip title="Search">
      <IconButton
        aria-label="Search"
        onClick={() => {
          if (!focusVisibleSearchInput()) openSearchDialog();
        }}
        sx={{
          display: pageHasField
            ? 'inline-flex'
            : { xs: 'inline-flex', md: 'none' },
        }}
      >
        <SearchIcon />
      </IconButton>
    </Tooltip>
  );
}
