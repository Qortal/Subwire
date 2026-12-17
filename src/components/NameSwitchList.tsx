import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { styled, type Theme } from '@mui/material/styles';
import {
  Box,
  Chip,
  CircularProgress,
  InputAdornment,
  ListSubheader,
  MenuItem,
  TextField,
  Typography,
} from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import SearchIcon from '@mui/icons-material/Search';
import StarIcon from '@mui/icons-material/Star';
import { LazyAvatar } from './LazyAvatar';
import { avatarUrl } from '../utils/avatarUrl';

/** Above this many names the list gets a search field. */
export const NAME_SEARCH_THRESHOLD = 20;

const LIST_WIDTH = 320;
const ROW_SELECTOR = '[data-name-row]';
/**
 * Height of the sticky search field plus a small gap. Rows keep this much
 * room above them when focus scrolls them into view, so the field never
 * covers the focused row.
 */
const SEARCH_HEADER_OFFSET = '60px';

const PrimaryBadge = styled(Chip)(({ theme }) => ({
  height: '20px',
  flexShrink: 0,
  fontSize: '11px',
  fontWeight: 600,
  borderRadius: '10px',
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(255, 193, 7, 0.2)'
      : 'rgba(255, 193, 7, 0.15)',
  color: theme.palette.mode === 'dark' ? '#ffc107' : '#f57c00',
  '& .MuiChip-icon': {
    fontSize: '14px',
    marginLeft: '4px',
    color: 'inherit',
  },
}));

const visuallyHidden = {
  border: 0,
  clip: 'rect(0 0 0 0)',
  height: '1px',
  margin: '-1px',
  overflow: 'hidden',
  padding: 0,
  position: 'absolute',
  whiteSpace: 'nowrap',
  width: '1px',
} as const;

/** The rows that can take focus, in the menu around `search`. */
const enabledRows = (search: HTMLElement | null) =>
  Array.from(
    search
      ?.closest('[role="menu"]')
      ?.querySelectorAll<HTMLElement>(ROW_SELECTOR) ?? []
  ).filter((row) => row.getAttribute('aria-disabled') !== 'true');

interface NameRowProps {
  name: string;
  isCurrent: boolean;
  isPrimary: boolean;
  disabled: boolean;
  highlighted: boolean;
  autoFocus: boolean;
  belowSearch: boolean;
  onPick: (name: string) => void;
  onRowKeyDown: (event: KeyboardEvent<HTMLLIElement>) => void;
}

const NameRow = memo(function NameRow({
  name,
  isCurrent,
  isPrimary,
  disabled,
  highlighted,
  autoFocus,
  belowSearch,
  onPick,
  onRowKeyDown,
}: NameRowProps) {
  return (
    <MenuItem
      data-name-row=""
      role="menuitemradio"
      aria-checked={isCurrent}
      autoFocus={autoFocus}
      disabled={disabled}
      onClick={() => onPick(name)}
      onKeyDown={onRowKeyDown}
      sx={{
        width: LIST_WIDTH,
        maxWidth: 'calc(100vw - 32px)',
        gap: 1.5,
        py: 1,
        ...(belowSearch && { scrollMarginTop: SEARCH_HEADER_OFFSET }),
        // The row Enter will pick: its own look, so it can't be mistaken for
        // a row under the pointer.
        ...(highlighted && {
          bgcolor: 'action.selected',
          boxShadow: (theme: Theme) =>
            `inset 3px 0 0 ${theme.palette.primary.main}`,
        }),
      }}
    >
      <LazyAvatar
        src={avatarUrl(name)}
        alt=""
        sx={{ width: 28, height: 28, fontSize: 14, flexShrink: 0 }}
      >
        {name.charAt(0).toUpperCase()}
      </LazyAvatar>
      <Typography
        variant="body2"
        noWrap
        title={name}
        fontWeight={isCurrent ? 700 : 400}
        sx={{ flex: 1, minWidth: 0 }}
      >
        @{name}
      </Typography>
      {isPrimary && (
        <PrimaryBadge icon={<StarIcon />} label="Primary" size="small" />
      )}
      <CheckIcon
        aria-hidden
        sx={{
          fontSize: 18,
          flexShrink: 0,
          color: 'primary.main',
          visibility: isCurrent ? 'visible' : 'hidden',
        }}
      />
    </MenuItem>
  );
});

interface NameSwitchListProps {
  names: string[];
  currentName?: string;
  primaryName?: string;
  isLoading: boolean;
  /** Rows are disabled while a switch is in progress. */
  disabled?: boolean;
  onSelect: (name: string) => void;
  /**
   * Called after the list changes size (first render, loading done, search
   * results), so the surrounding popover can update its position.
   */
  onLayoutChange?: () => void;
}

/**
 * The rows of a name switcher menu, meant as children of an MUI `Menu`: each
 * name with its avatar, plus a search field when the account has more than
 * {@link NAME_SEARCH_THRESHOLD} names. Arrow keys move between the field and
 * the rows, Enter in the field picks the first match.
 */
export function NameSwitchList({
  names,
  currentName,
  primaryName,
  isLoading,
  disabled = false,
  onSelect,
  onLayoutChange,
}: NameSwitchListProps) {
  const [query, setQuery] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const deferredQuery = useDeferredValue(query);
  const searchRef = useRef<HTMLInputElement>(null);
  const hasSearch = names.length > NAME_SEARCH_THRESHOLD;

  const filtered = useMemo(() => {
    const needle = deferredQuery.trim().toLowerCase();
    if (!hasSearch || !needle) return names;
    return names.filter((name) => name.toLowerCase().includes(needle));
  }, [names, deferredQuery, hasSearch]);

  // Keep the callbacks given to the memoized rows stable.
  const onSelectRef = useRef(onSelect);
  const onLayoutChangeRef = useRef(onLayoutChange);
  useLayoutEffect(() => {
    onSelectRef.current = onSelect;
    onLayoutChangeRef.current = onLayoutChange;
  });

  const pick = useCallback((name: string) => onSelectRef.current(name), []);
  const queryRef = useRef(query);
  queryRef.current = query;

  const getRows = () => enabledRows(searchRef.current);

  // From the first row ArrowUp, and from the last row ArrowDown, go back to
  // the search field. Typing a letter continues the search instead of
  // jumping between rows, and Escape clears a search before it closes.
  const handleRowKeyDown = useCallback(
    (event: KeyboardEvent<HTMLLIElement>) => {
      const search = searchRef.current;
      if (!search) return;
      if (event.key === 'Escape' && queryRef.current) {
        event.preventDefault();
        event.stopPropagation();
        setQuery('');
        search.focus();
        return;
      }
      if (event.key === 'ArrowDown') {
        const rows = enabledRows(search);
        if (rows[rows.length - 1] === event.currentTarget) {
          event.preventDefault();
          event.stopPropagation();
          search.focus();
        }
        return;
      }
      const isFirstRow =
        search.closest('[role="menu"]')?.querySelector(ROW_SELECTOR) ===
        event.currentTarget;
      const isTyping =
        event.key.length === 1 &&
        event.key !== ' ' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey;
      if ((event.key === 'ArrowUp' && isFirstRow) || isTyping) {
        if (!isTyping) event.preventDefault();
        event.stopPropagation();
        search.focus();
      }
    },
    []
  );

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        event.preventDefault();
        event.stopPropagation();
        const rows = getRows();
        (event.key === 'ArrowDown' ? rows[0] : rows[rows.length - 1])?.focus();
        return;
      }
      case 'Enter': {
        event.preventDefault();
        event.stopPropagation();
        const needle = query.trim().toLowerCase();
        const first =
          needle && names.find((name) => name.toLowerCase().includes(needle));
        if (first && !disabled) pick(first);
        return;
      }
      case 'Escape':
        // A first Escape clears the search, the next one closes the menu.
        if (query) {
          event.preventDefault();
          event.stopPropagation();
          setQuery('');
        }
        return;
      case 'Tab':
        return;
      default:
        // Keep the menu's type-ahead and Home/End handling out of the field.
        event.stopPropagation();
    }
  };

  const isEmpty = !isLoading && names.length === 0;
  const hasNoMatch = !isLoading && names.length > 0 && filtered.length === 0;

  useLayoutEffect(() => {
    onLayoutChangeRef.current?.();
  }, [isLoading, filtered.length, hasSearch]);

  // Long lists start in the search field once the names are known. Short
  // lists focus the current name instead (the row's autoFocus).
  useEffect(() => {
    if (!isLoading && hasSearch) searchRef.current?.focus();
  }, [isLoading, hasSearch]);

  const currentIndex = currentName ? filtered.indexOf(currentName) : -1;
  const focusIndex = currentIndex >= 0 ? currentIndex : 0;
  const highlightFirst =
    isSearchFocused && query.trim().length > 0 && filtered.length > 0;

  return (
    <>
      {hasSearch && !isLoading && (
        <ListSubheader
          role="none"
          disableGutters
          sx={{
            px: 1.5,
            pt: 0.5,
            pb: 1,
            lineHeight: 'normal',
            bgcolor: 'background.paper',
          }}
        >
          <TextField
            inputRef={searchRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleSearchKeyDown}
            onFocus={() => setIsSearchFocused(true)}
            onBlur={() => setIsSearchFocused(false)}
            placeholder={`Search ${names.length} names`}
            size="small"
            fullWidth
            autoComplete="off"
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
              },
              htmlInput: {
                'aria-label': 'Search your names',
                spellCheck: false,
              },
            }}
            sx={{
              width: LIST_WIDTH - 24,
              maxWidth: '100%',
              '& .MuiOutlinedInput-root': { borderRadius: '10px' },
            }}
          />
          <Box component="span" role="status" sx={visuallyHidden}>
            {deferredQuery.trim()
              ? `${filtered.length} ${filtered.length === 1 ? 'name' : 'names'} found`
              : ''}
          </Box>
        </ListSubheader>
      )}

      {isLoading ? (
        <MenuItem
          disabled
          sx={{ gap: 1.5, width: LIST_WIDTH, maxWidth: '100%' }}
        >
          <CircularProgress size={20} />
          <Typography variant="body2">Loading names…</Typography>
        </MenuItem>
      ) : isEmpty ? (
        <MenuItem disabled>
          <Typography variant="body2" color="text.secondary">
            No names found
          </Typography>
        </MenuItem>
      ) : hasNoMatch ? (
        <Box
          component="li"
          role="none"
          sx={{ px: 2, py: 1.5, width: LIST_WIDTH, maxWidth: '100%' }}
        >
          <Typography variant="body2" color="text.secondary" noWrap>
            No names match “{deferredQuery.trim()}”
          </Typography>
        </Box>
      ) : (
        filtered.map((name, index) => (
          <NameRow
            key={name}
            name={name}
            isCurrent={name === currentName}
            isPrimary={name === primaryName}
            disabled={disabled}
            highlighted={highlightFirst && index === 0}
            autoFocus={!hasSearch && index === focusIndex}
            belowSearch={hasSearch}
            onPick={pick}
            onRowKeyDown={handleRowKeyDown}
          />
        ))
      )}
    </>
  );
}
