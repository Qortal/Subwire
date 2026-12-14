import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Autocomplete,
  AutocompleteRenderGroupParams,
  Box,
  Button,
  InputAdornment,
  LinearProgress,
  PopperProps,
  Skeleton,
  TextField,
  Typography,
} from '@mui/material';
import {
  History as HistoryIcon,
  OpenInNew as OpenIcon,
  Search as SearchIcon,
  KeyboardReturn as ReturnIcon,
} from '@mui/icons-material';
import { useAtom } from 'jotai';
import { useLocation, useNavigate } from 'react-router-dom';
import { useUnifiedSearch } from '../../hooks/useUnifiedSearch';
import { useSearchIndex } from '../../hooks/useSearchIndex';
import {
  pushRecentSearch,
  recentSearchesAtom,
} from '../../state/global/search';
import { prefetchCoverThumbs } from '../../utils/coverThumbCache';
import { IndexedPublication } from '../../utils/searchIndex';
import { WriterHit } from '../../utils/searchWriters';
import { PubOption, WriterOption } from './SearchOptionRow';

export type SearchBoxVariant = 'header' | 'hero' | 'dialog';

type SearchOption =
  | { group: 'Recent'; kind: 'recent'; q: string }
  | { group: 'Open'; kind: 'direct'; name: string; identifier: string }
  | { group: 'Writers'; kind: 'writer'; hit: WriterHit }
  | { group: 'Publications'; kind: 'pub'; row: IndexedPublication }
  | { group: 'Publications'; kind: 'skeleton'; id: number }
  | { group: 'Publications'; kind: 'error' }
  | { group: string; kind: 'note'; id: string; text: string }
  | { group: ''; kind: 'all'; q: string };

interface SearchBoxProps {
  variant: SearchBoxVariant;
  initialQuery?: string;
  autoFocus?: boolean;
  /** Called after the box navigates somewhere. */
  onDone?: () => void;
  /** Replaces the default "go to /search?q=" when a query is submitted. */
  onSubmitQuery?: (q: string) => void;
}

const PLACEHOLDER = 'Search writers and publications';

const searchUrl = (q: string, tab?: 'writers' | 'publications') =>
  `/search?q=${encodeURIComponent(q)}${tab ? `&tab=${tab}` : ''}`;

function optionKey(o: SearchOption): string {
  switch (o.kind) {
    case 'recent':
      return `recent:${o.q}`;
    case 'direct':
      return `direct:${o.name}/${o.identifier}`;
    case 'writer':
      return `writer:${o.hit.name}`;
    case 'pub':
      return `pub:${o.row.name}/${o.row.identifier}`;
    case 'skeleton':
      return `skeleton:${o.id}`;
    case 'error':
      return 'error';
    case 'note':
      return `note:${o.id}`;
    case 'all':
      return 'all';
  }
}

function optionLabel(o: SearchOption | string): string {
  if (typeof o === 'string') return o;
  switch (o.kind) {
    case 'recent':
    case 'all':
      return o.q;
    case 'writer':
      return o.hit.name;
    case 'pub':
      return o.row.title;
    case 'direct':
      return o.identifier;
    default:
      return '';
  }
}

/** Renders the dropdown in place (below the field) instead of floating. */
function InlinePopper({ open, children, className, role }: PopperProps) {
  if (!open) return null;
  return (
    <div className={className} role={role} style={{ position: 'static' }}>
      {typeof children === 'function' ? null : children}
    </div>
  );
}

function GroupHeader({
  label,
  count,
  action,
}: {
  label: string;
  count?: string;
  action?: React.ReactNode;
}) {
  return (
    <Box
      sx={{
        position: 'sticky',
        top: -8,
        zIndex: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 1,
        px: 2,
        pt: 1,
        pb: 0.5,
        bgcolor: 'background.paper',
      }}
    >
      <Typography
        variant="caption"
        sx={{
          fontWeight: 700,
          letterSpacing: 0.5,
          textTransform: 'uppercase',
          color: 'text.secondary',
        }}
      >
        {label}
        {count ? ` · ${count}` : ''}
      </Typography>
      {action}
    </Box>
  );
}

export function SearchBox({
  variant,
  initialQuery,
  autoFocus,
  onDone,
  onSubmitQuery,
}: SearchBoxProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const keepOpenRef = useRef(false);
  const [input, setInput] = useState(initialQuery ?? '');
  const [open, setOpen] = useState(false);
  const [recents, setRecents] = useAtom(recentSearchesAtom);
  const { ensure } = useSearchIndex();
  const search = useUnifiedSearch(input, { mode: 'typeahead' });

  useEffect(() => {
    if (initialQuery !== undefined) setInput(initialQuery);
  }, [initialQuery]);

  // Discover and the results page warm the index as soon as they show.
  useEffect(() => {
    if (variant === 'hero') ensure();
  }, [variant, ensure]);

  const trimmed = input.trim();
  const recentList = useMemo(
    () =>
      Array.isArray(recents)
        ? recents.filter((x): x is string => typeof x === 'string')
        : [],
    [recents]
  );

  const options = useMemo((): SearchOption[] => {
    if (!trimmed) {
      return recentList.map((q) => ({ group: 'Recent', kind: 'recent', q }));
    }
    const list: SearchOption[] = [];
    if (search.direct) {
      list.push({ group: 'Open', kind: 'direct', ...search.direct });
    }
    for (const hit of search.writers) {
      list.push({ group: 'Writers', kind: 'writer', hit });
    }
    if (search.status.names === 'error') {
      list.push({
        group: 'Writers',
        kind: 'note',
        id: 'names-error',
        text: 'Name search unavailable',
      });
    }
    if (!search.writersOnly && !search.direct) {
      if (search.publications.length) {
        for (const h of search.publications) {
          list.push({ group: 'Publications', kind: 'pub', row: h.row });
        }
      } else if (search.status.index === 'loading') {
        for (let id = 0; id < 3; id++) {
          list.push({ group: 'Publications', kind: 'skeleton', id });
        }
      } else if (search.status.index === 'error') {
        list.push({ group: 'Publications', kind: 'error' });
      }
    }
    const hasResults =
      !!search.direct ||
      search.writers.length > 0 ||
      search.publications.length > 0;
    if (hasResults && !search.direct) {
      list.push({ group: '', kind: 'all', q: trimmed });
    } else if (
      !hasResults &&
      search.settled &&
      search.status.index !== 'error' &&
      search.status.names !== 'error'
    ) {
      list.push({
        group: '',
        kind: 'note',
        id: 'empty',
        text: `No writers or publications match “${trimmed}”. Try fewer or different words.`,
      });
    }
    return list;
  }, [trimmed, recentList, search]);

  const popupOpen = open && options.length > 0;

  // Prefetch small covers for the top results once the query has settled.
  const topRowsRef = useRef<IndexedPublication[]>([]);
  topRowsRef.current = search.publications.slice(0, 3).map((h) => h.row);
  const topKey = topRowsRef.current.map((r) => r.identifier).join('|');
  useEffect(() => {
    if (!popupOpen || !topKey) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      void prefetchCoverThumbs(topRowsRef.current, ctrl.signal);
    }, 400);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [popupOpen, topKey]);

  const remember = useCallback(
    (q: string) => setRecents((prev) => pushRecentSearch(prev, q)),
    [setRecents]
  );

  const afterNavigate = useCallback(() => {
    if (variant !== 'hero') setInput('');
    setOpen(false);
    inputRef.current?.blur();
    onDone?.();
  }, [variant, onDone]);

  const submit = useCallback(
    (q: string) => {
      const text = q.trim();
      if (!text) return;
      remember(text);
      if (onSubmitQuery) onSubmitQuery(text);
      else navigate(searchUrl(text));
      afterNavigate();
    },
    [remember, onSubmitQuery, navigate, afterNavigate]
  );

  const go = useCallback(
    (path: string, withFrom = false) => {
      if (trimmed) remember(trimmed);
      navigate(
        path,
        withFrom ? { state: { from: location.pathname } } : undefined
      );
      afterNavigate();
    },
    [trimmed, remember, navigate, location.pathname, afterNavigate]
  );

  const handleChange = (
    _event: React.SyntheticEvent,
    value: SearchOption | string | null
  ) => {
    if (value === null) return;
    if (typeof value === 'string') {
      submit(value);
      return;
    }
    switch (value.kind) {
      case 'all':
        submit(value.q);
        break;
      case 'writer':
        go(`/author/${value.hit.name}`);
        break;
      case 'pub':
        go(`/publication/${value.row.name}/${value.row.identifier}`, true);
        break;
      case 'direct':
        go(`/publication/${value.name}/${value.identifier}`, true);
        break;
      case 'recent':
        keepOpenRef.current = true;
        setInput(value.q);
        break;
      case 'error':
        keepOpenRef.current = true;
        search.retry();
        break;
    }
  };

  const seeAll = (tab: 'writers' | 'publications') => (
    <Button
      size="small"
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => go(searchUrl(trimmed, tab))}
      sx={{ textTransform: 'none', minWidth: 0, py: 0, fontWeight: 600 }}
    >
      See all
    </Button>
  );

  const renderGroup = (params: AutocompleteRenderGroupParams) => {
    let header: React.ReactNode = null;
    if (params.group === 'Recent') {
      header = (
        <GroupHeader
          label="Recent searches"
          action={
            <Button
              size="small"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setRecents([])}
              sx={{ textTransform: 'none', minWidth: 0, py: 0 }}
            >
              Clear
            </Button>
          }
        />
      );
    } else if (params.group === 'Writers') {
      header = (
        <GroupHeader
          label="Writers"
          count={search.writersTotal ? String(search.writersTotal) : undefined}
          action={search.writers.length ? seeAll('writers') : undefined}
        />
      );
    } else if (params.group === 'Publications') {
      header = (
        <GroupHeader
          label="Publications"
          count={
            search.publicationsTotal
              ? String(search.publicationsTotal)
              : undefined
          }
          action={
            search.publications.length ? seeAll('publications') : undefined
          }
        />
      );
    } else if (params.group === 'Open') {
      header = <GroupHeader label="Open link" />;
    }
    return (
      <li key={params.key}>
        {header}
        <Box component="ul" sx={{ p: 0 }}>
          {params.children}
        </Box>
      </li>
    );
  };

  const renderOption = (
    props: React.HTMLAttributes<HTMLLIElement> & { key: string },
    option: SearchOption
  ) => {
    const { key, ...rest } = props;
    let content: React.ReactNode;
    switch (option.kind) {
      case 'recent':
        content = (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.5,
              minWidth: 0,
            }}
          >
            <HistoryIcon fontSize="small" sx={{ color: 'text.secondary' }} />
            <Typography variant="body2" noWrap>
              {option.q}
            </Typography>
          </Box>
        );
        break;
      case 'writer':
        content = (
          <WriterOption
            hit={option.hit}
            tokens={search.tokens}
            hasAvatar={search.avatarNames.has(option.hit.name)}
          />
        );
        break;
      case 'pub':
        content = <PubOption row={option.row} tokens={search.tokens} />;
        break;
      case 'direct':
        content = (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.5,
              minWidth: 0,
            }}
          >
            <OpenIcon fontSize="small" sx={{ color: 'primary.main' }} />
            <Typography variant="body2" noWrap>
              Open the publication by <strong>{option.name}</strong>
            </Typography>
          </Box>
        );
        break;
      case 'skeleton':
        content = (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.5,
              width: '100%',
            }}
          >
            <Skeleton variant="rounded" width={48} height={48} />
            <Box sx={{ flex: 1 }}>
              <Skeleton width="70%" />
              <Skeleton width="45%" />
            </Box>
          </Box>
        );
        break;
      case 'error':
        content = (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1,
              width: '100%',
            }}
          >
            <Typography variant="body2" color="text.secondary">
              Couldn’t load publications
            </Typography>
            <Button
              size="small"
              variant="outlined"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              sx={{ textTransform: 'none' }}
            >
              Retry
            </Button>
          </Box>
        );
        break;
      case 'note':
        content = (
          <Typography variant="caption" color="text.secondary">
            {option.text}
          </Typography>
        );
        break;
      case 'all':
        content = (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.5,
              width: '100%',
              minWidth: 0,
            }}
          >
            <SearchIcon fontSize="small" sx={{ color: 'primary.main' }} />
            <Typography
              variant="body2"
              noWrap
              sx={{ flex: 1, fontWeight: 600 }}
            >
              See all results for “{option.q}”
            </Typography>
            <ReturnIcon
              fontSize="small"
              sx={{
                color: 'text.disabled',
                display: { xs: 'none', md: 'block' },
              }}
            />
          </Box>
        );
        break;
    }
    return (
      <li key={key} {...rest}>
        {content}
      </li>
    );
  };

  const fieldSx =
    variant === 'header'
      ? {
          '& .MuiOutlinedInput-root': {
            height: 40,
            py: 0,
            borderRadius: '10px',
            bgcolor: 'action.hover',
            '& .MuiOutlinedInput-notchedOutline': {
              borderColor: 'transparent',
            },
            '&:hover .MuiOutlinedInput-notchedOutline': {
              borderColor: 'divider',
            },
            '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
              borderColor: 'primary.main',
            },
          },
        }
      : variant === 'hero'
        ? {
            '& .MuiOutlinedInput-root': {
              height: 56,
              py: 0,
              borderRadius: '12px',
              bgcolor: 'background.paper',
              transition: 'all 0.2s ease',
              '&.Mui-focused': {
                boxShadow: (theme: { palette: { mode: string } }) =>
                  `0 0 0 3px ${theme.palette.mode === 'light' ? 'rgba(99, 102, 241, 0.1)' : 'rgba(129, 140, 248, 0.15)'}`,
              },
            },
          }
        : {
            '& .MuiOutlinedInput-root': {
              height: 52,
              py: 0,
              borderRadius: '12px',
            },
          };

  const rootSx =
    variant === 'header'
      ? { flex: 1, width: '100%', maxWidth: 420 }
      : variant === 'hero'
        ? { width: '100%', maxWidth: 640 }
        : { width: '100%' };

  const listboxMaxHeight =
    variant === 'dialog'
      ? { xs: 'calc(100vh - 120px)', sm: '60vh' }
      : 'min(70vh, 560px)';

  return (
    <Autocomplete<SearchOption, false, false, true>
      freeSolo
      options={options}
      filterOptions={(x) => x}
      autoHighlight={false}
      includeInputInList
      openOnFocus
      clearOnBlur={false}
      clearOnEscape
      blurOnSelect={false}
      selectOnFocus={false}
      handleHomeEndKeys={false}
      disablePortal={variant === 'dialog'}
      value={null}
      inputValue={input}
      open={popupOpen}
      onOpen={() => setOpen(true)}
      onClose={() => {
        if (keepOpenRef.current) {
          keepOpenRef.current = false;
          return;
        }
        setOpen(false);
      }}
      onInputChange={(_e, value, reason) => {
        // Only typing and clearing change the text: selecting an option
        // reports the option's label here, which must not replace the query.
        if (reason !== 'input' && reason !== 'clear') return;
        setInput(value);
      }}
      onChange={handleChange}
      onFocus={ensure}
      onMouseEnter={ensure}
      groupBy={(o) => o.group}
      getOptionLabel={optionLabel}
      getOptionKey={(o) => (typeof o === 'string' ? o : optionKey(o))}
      getOptionDisabled={(o) => o.kind === 'skeleton' || o.kind === 'note'}
      renderGroup={renderGroup}
      renderOption={renderOption}
      sx={rootSx}
      slots={variant === 'dialog' ? { popper: InlinePopper } : undefined}
      slotProps={{
        popper:
          variant === 'dialog'
            ? undefined
            : {
                placement: 'bottom-start',
                sx: { minWidth: { md: 420 } },
              },
        listbox: { sx: { maxHeight: listboxMaxHeight } },
        paper:
          variant === 'dialog'
            ? { elevation: 0, sx: { mt: 1, bgcolor: 'transparent' } }
            : undefined,
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          autoFocus={autoFocus}
          placeholder={PLACEHOLDER}
          inputRef={inputRef}
          sx={fieldSx}
          inputProps={{
            ...params.inputProps,
            'aria-label': PLACEHOLDER,
            'data-subwire-search-input': '',
          }}
          InputProps={{
            ...params.InputProps,
            startAdornment: (
              <InputAdornment position="start" sx={{ ml: 0.5 }}>
                <SearchIcon sx={{ color: 'text.secondary' }} />
              </InputAdornment>
            ),
            endAdornment: (
              <>
                {variant === 'header' && !input && (
                  <Box
                    component="kbd"
                    sx={{
                      display: { xs: 'none', md: 'inline-flex' },
                      alignItems: 'center',
                      justifyContent: 'center',
                      minWidth: 22,
                      height: 22,
                      px: 0.75,
                      mr: 0.5,
                      borderRadius: 1,
                      border: 1,
                      borderColor: 'divider',
                      color: 'text.secondary',
                      fontSize: 12,
                      fontFamily: 'inherit',
                    }}
                  >
                    /
                  </Box>
                )}
                {params.InputProps.endAdornment}
                {search.status.names === 'loading' && trimmed.length >= 2 && (
                  <LinearProgress
                    aria-label="Searching names"
                    sx={{
                      position: 'absolute',
                      left: 12,
                      right: 12,
                      bottom: 0,
                      height: 2,
                      borderRadius: 1,
                    }}
                  />
                )}
              </>
            ),
          }}
        />
      )}
    />
  );
}
