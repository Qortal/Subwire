import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import { styled } from '@mui/material/styles';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  MenuItem,
  Select,
  Tab,
  Tabs,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { Search as SearchIcon } from '@mui/icons-material';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAtom } from 'jotai';
import { ListItem, QortalMetadata } from 'qapp-core';
import { SearchBox } from '../components/search/SearchBox';
import {
  WriterChips,
  WriterResultCard,
} from '../components/search/WriterResultCard';
import { ArticleCard } from '../components/ArticleCard';
import { ArticleFeedItem } from '../components/ArticleFeedList';
import { LoaderItem } from '../components/LoaderState';
import { useUnifiedSearch } from '../hooks/useUnifiedSearch';
import { useHiddenPublishers } from '../hooks/useHiddenPublishers';
import { useSearchIndex } from '../hooks/useSearchIndex';
import { pushRecentSearch, recentSearchesAtom } from '../state/global/search';
import {
  INDEX_CAP,
  IndexedPublication,
  PublicationHit,
  rowTime,
} from '../utils/searchIndex';
import { topAuthors } from '../utils/searchWriters';
import { MAX_QUERY_LENGTH } from '../utils/searchText';

const PageHeader = styled(Box)(({ theme }) => ({
  backgroundColor: theme.palette.background.paper,
  padding: theme.spacing(6, 0, 4),
  borderBottom: `1px solid ${theme.palette.divider}`,
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(4, 0, 3),
  },
}));

const EmptyState = styled(Box)(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  textAlign: 'center',
  padding: theme.spacing(6, 2),
  gap: theme.spacing(1.5),
  color: theme.palette.text.secondary,
}));

const SectionTitle = ({ children }: { children: React.ReactNode }) => (
  <Typography
    variant="h6"
    fontWeight={600}
    sx={{ mb: 2, fontSize: { xs: '1.125rem', sm: '1.25rem' } }}
  >
    {children}
  </Typography>
);

type TabValue = 'all' | 'writers' | 'publications';
type TypeFilter = 'all' | 'essay' | 'episode' | 'subscribers';

const TABS: TabValue[] = ['all', 'writers', 'publications'];
const SORTS = ['relevance', 'newest'] as const;
const TYPES: Array<{ value: TypeFilter; label: string }> = [
  { value: 'all', label: 'All types' },
  { value: 'essay', label: 'Essays' },
  { value: 'episode', label: 'Episodes' },
  { value: 'subscribers', label: 'For subscribers' },
];

function oneOf<T extends string>(
  value: string | null,
  allowed: readonly T[],
  fallback: T
): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function toQortalMetadata(row: IndexedPublication): QortalMetadata {
  return {
    name: row.name,
    identifier: row.identifier,
    service: 'DOCUMENT',
    size: row.size,
    created: row.created,
    updated: row.updated,
    metadata: { title: row.title, description: row.subtitle },
  } as QortalMetadata;
}

/** Short stable hash, so a list name changes only when its results do. */
function hashKey(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

const listItem = (item: ListItem) => (
  <ArticleCard qortalMetadata={item.qortalMetadata} data={item.data} />
);
const loaderItem = () => <LoaderItem />;

function PublicationList({
  rows,
  limit = 20,
}: {
  rows: IndexedPublication[];
  limit?: number;
}) {
  const listOfResources = useMemo(() => rows.map(toQortalMetadata), [rows]);
  const listName = useMemo(
    () =>
      `SEARCH_${hashKey(rows.map((r) => `${r.name}/${r.identifier}`).join('|'))}_${limit}`,
    [rows, limit]
  );
  if (rows.length === 0) return null;
  return (
    <PublicationPages
      key={listName}
      listName={listName}
      items={listOfResources}
      limit={limit}
    />
  );
}

const shownKey = (listName: string) => `search-shown-${listName}`;
const scrollKey = (listName: string) => `scroll-position-${listName}`;

/**
 * Index rows paged on the client. Each card shows its title from the index
 * at once and loads the article only when it is about to scroll into view.
 */
function PublicationPages({
  listName,
  items,
  limit,
}: {
  listName: string;
  items: QortalMetadata[];
  limit: number;
}) {
  const [shown, setShown] = useState(
    () => Number(sessionStorage.getItem(shownKey(listName))) || limit
  );
  useEffect(() => {
    sessionStorage.setItem(shownKey(listName), String(shown));
  }, [listName, shown]);

  // Back from an article lands where the reader left the list.
  useEffect(() => {
    const saved = Number(sessionStorage.getItem(scrollKey(listName)));
    if (saved > 0) window.scrollTo(0, saved);
  }, [listName]);
  useLayoutEffect(
    () => () => {
      sessionStorage.setItem(scrollKey(listName), String(window.scrollY));
    },
    [listName]
  );

  return (
    <Box
      sx={{
        maxWidth: 900,
        mx: 'auto',
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: '20px',
      }}
    >
      {items.slice(0, shown).map((item, index) => (
        <ArticleFeedItem
          key={`${item.name}-${item.identifier}`}
          item={item}
          index={index}
          listItem={listItem}
          loaderItem={loaderItem}
          retryAttempts={2}
        />
      ))}
      {items.length > shown && (
        <Box sx={{ textAlign: 'center', mt: 1 }}>
          <Button
            variant="outlined"
            onClick={() => setShown((n) => n + limit)}
            sx={{ textTransform: 'none', borderRadius: 2 }}
          >
            Show more
          </Button>
        </Box>
      )}
    </Box>
  );
}

export const SearchPage = () => {
  const navigate = useNavigate();
  const isPhone = useMediaQuery((theme) => theme.breakpoints.down('sm'));
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') || '').slice(0, MAX_QUERY_LENGTH).trim();
  const tab = oneOf(params.get('tab'), TABS, 'all');
  const type = oneOf(
    params.get('type'),
    TYPES.map((t) => t.value),
    'all'
  );
  const sort = oneOf(params.get('sort'), SORTS, 'relevance');

  const [recents, setRecents] = useAtom(recentSearchesAtom);
  const { snapshot, status, ensure, refresh } = useSearchIndex();
  const search = useUnifiedSearch(q, { mode: 'full' });

  useEffect(() => {
    ensure();
  }, [ensure]);

  useEffect(() => {
    if (q) setRecents((prev) => pushRecentSearch(prev, q));
  }, [q, setRecents]);

  useEffect(() => {
    const previous = document.title;
    document.title = q ? `${q} · Search · SubWire` : 'Search · SubWire';
    return () => {
      document.title = previous;
    };
  }, [q]);

  const updateParams = useCallback(
    (patch: Record<string, string | null>, push = false) => {
      const next = new URLSearchParams(params);
      for (const [k, v] of Object.entries(patch)) {
        if (v === null) next.delete(k);
        else next.set(k, v);
      }
      setParams(next, { replace: !push });
    },
    [params, setParams]
  );

  const submitQuery = useCallback(
    (text: string) => updateParams({ q: text }, true),
    [updateParams]
  );

  const filteredPublications = useMemo((): PublicationHit[] => {
    let hits = search.publications;
    if (type === 'essay' || type === 'episode') {
      hits = hits.filter((h) => h.row.kind === type);
    } else if (type === 'subscribers') {
      hits = hits.filter((h) => h.row.group);
    }
    if (sort === 'newest') {
      hits = [...hits].sort((a, b) => rowTime(b.row) - rowTime(a.row));
    }
    return hits;
  }, [search.publications, type, sort]);

  const allRows = useMemo(
    () => search.publications.map((h) => h.row),
    [search.publications]
  );
  const filteredRows = useMemo(
    () => filteredPublications.map((h) => h.row),
    [filteredPublications]
  );
  const firstRows = useMemo(() => allRows.slice(0, 20), [allRows]);

  const { hidden: hiddenPublishers, isHidden } = useHiddenPublishers();
  const newestRows = useMemo(
    () =>
      snapshot
        ? snapshot.rows
            .filter((row) => !isHidden(row.name))
            .sort((a, b) => rowTime(b) - rowTime(a))
            .slice(0, 10)
        : [],
    [snapshot, isHidden]
  );
  const activeAuthors = useMemo(
    () =>
      topAuthors(snapshot, 8 + hiddenPublishers.length)
        .filter((author) => !isHidden(author.name))
        .slice(0, 8),
    [snapshot, hiddenPublishers.length, isHidden]
  );

  const openWriter = useCallback(
    (name: string) => navigate(`/author/${encodeURIComponent(name)}`),
    [navigate]
  );

  const writersLabel = `Writers (${search.writersCapped ? '50+' : search.writersTotal})`;
  const publicationsLabel = `Publications (${search.publicationsTotal})`;
  const indexFailed = status === 'error' && !snapshot;
  const nothingFound =
    !!q &&
    search.settled &&
    search.writersTotal === 0 &&
    search.publicationsTotal === 0;

  const writerCards = (count?: number) => (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {(count ? search.writers.slice(0, count) : search.writers).map((hit) => (
        <WriterResultCard
          key={hit.name}
          hit={hit}
          hasAvatar={search.avatarNames.has(hit.name)}
          onClick={() => openWriter(hit.name)}
        />
      ))}
    </Box>
  );

  const writersLoading =
    search.writers.length === 0 && search.status.names === 'loading';
  const publicationsLoading =
    search.publications.length === 0 && search.status.index === 'loading';

  const renderEmptyQuery = () => {
    const recentList = Array.isArray(recents) ? recents : [];
    return (
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        {recentList.length > 0 && (
          <Box>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                mb: 1.5,
              }}
            >
              <SectionTitle>Recent searches</SectionTitle>
              <Button
                size="small"
                onClick={() => setRecents([])}
                sx={{ textTransform: 'none', mb: 2 }}
              >
                Clear
              </Button>
            </Box>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
              {recentList.map((r) => (
                <Chip
                  key={r}
                  label={r}
                  clickable
                  variant="outlined"
                  onClick={() => submitQuery(r)}
                />
              ))}
            </Box>
          </Box>
        )}
        {activeAuthors.length > 0 && (
          <Box>
            <SectionTitle>Most active writers</SectionTitle>
            <WriterChips authors={activeAuthors} />
          </Box>
        )}
        <Box>
          <SectionTitle>Newest publications</SectionTitle>
          {newestRows.length ? (
            <PublicationList rows={newestRows} limit={10} />
          ) : (
            <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
              <CircularProgress />
            </Box>
          )}
        </Box>
      </Box>
    );
  };

  const renderNothingFound = () => (
    <EmptyState>
      <SearchIcon sx={{ fontSize: 64, opacity: 0.3 }} />
      <Typography variant="h6" color="text.primary">
        Nothing found for “{q}”
      </Typography>
      <Typography variant="body2">
        Try fewer or different words, check the spelling, or search for a
        writer’s name.
      </Typography>
      {tab !== 'writers' && (
        <Button
          variant="outlined"
          onClick={() => updateParams({ tab: 'writers' })}
          sx={{ mt: 1, textTransform: 'none', borderRadius: 2 }}
        >
          Search all Qortal names for “{q}”
        </Button>
      )}
    </EmptyState>
  );

  const renderAll = () => (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      {!search.writersOnly || search.writers.length > 0 ? (
        <Box>
          <SectionTitle>Writers</SectionTitle>
          {writersLoading ? (
            <CircularProgress size={28} />
          ) : search.writers.length ? (
            <>
              {writerCards(6)}
              {search.writers.length > 6 && (
                <Button
                  onClick={() => updateParams({ tab: 'writers' })}
                  sx={{ mt: 2, textTransform: 'none' }}
                >
                  See all writers
                </Button>
              )}
            </>
          ) : (
            <Typography variant="body2" color="text.secondary">
              No writers match “{q}”.
            </Typography>
          )}
        </Box>
      ) : null}
      {!search.writersOnly && (
        <Box>
          <SectionTitle>Publications</SectionTitle>
          {publicationsLoading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
              <CircularProgress />
            </Box>
          ) : firstRows.length ? (
            <>
              <PublicationList rows={firstRows} />
              {allRows.length > firstRows.length && (
                <Box sx={{ textAlign: 'center', mt: 3 }}>
                  <Button
                    variant="outlined"
                    onClick={() => updateParams({ tab: 'publications' })}
                    sx={{ textTransform: 'none', borderRadius: 2 }}
                  >
                    See all {allRows.length} publications
                  </Button>
                </Box>
              )}
            </>
          ) : (
            <Typography variant="body2" color="text.secondary">
              No publications match “{q}”.
            </Typography>
          )}
        </Box>
      )}
    </Box>
  );

  const renderWriters = () => (
    <Box>
      {writersLoading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
          <CircularProgress />
        </Box>
      ) : search.writers.length ? (
        writerCards()
      ) : search.status.names === 'error' ? (
        <Alert
          severity="warning"
          action={
            <Button color="inherit" size="small" onClick={search.retry}>
              Retry
            </Button>
          }
        >
          Name search is unavailable right now.
        </Alert>
      ) : (
        renderNothingFound()
      )}
      {search.hasMoreWriters && search.writers.length > 0 && (
        <Box sx={{ textAlign: 'center', mt: 3 }}>
          <Button
            variant="outlined"
            onClick={search.loadMoreWriters}
            disabled={search.loadingMoreWriters}
            sx={{ textTransform: 'none', borderRadius: 2 }}
          >
            {search.loadingMoreWriters ? 'Loading…' : 'Load more'}
          </Button>
        </Box>
      )}
    </Box>
  );

  const renderPublications = () => (
    <Box>
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
          mb: 3,
        }}
      >
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          {TYPES.map((t) => (
            <Chip
              key={t.value}
              label={t.label}
              clickable
              color={type === t.value ? 'primary' : 'default'}
              variant={type === t.value ? 'filled' : 'outlined'}
              onClick={() =>
                updateParams({ type: t.value === 'all' ? null : t.value })
              }
            />
          ))}
        </Box>
        <Select
          size="small"
          value={sort}
          inputProps={{ 'aria-label': 'Sort publications' }}
          onChange={(e) =>
            updateParams({
              sort: e.target.value === 'relevance' ? null : e.target.value,
            })
          }
          sx={{ minWidth: 140, borderRadius: 2 }}
        >
          <MenuItem value="relevance">Relevance</MenuItem>
          <MenuItem value="newest">Newest</MenuItem>
        </Select>
      </Box>
      {publicationsLoading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
          <CircularProgress />
        </Box>
      ) : filteredRows.length ? (
        <PublicationList rows={filteredRows} />
      ) : search.publicationsTotal === 0 ? (
        renderNothingFound()
      ) : (
        <Typography variant="body2" color="text.secondary">
          No publications of this type match “{q}”.
        </Typography>
      )}
    </Box>
  );

  return (
    <>
      <PageHeader>
        <Container maxWidth="lg" sx={{ px: { xs: 2, sm: 3 } }}>
          <Typography
            variant="h3"
            fontWeight={700}
            gutterBottom
            sx={{ fontSize: { xs: '2rem', sm: '2.5rem', md: '3rem' } }}
          >
            Search
          </Typography>
          <Typography
            variant="h6"
            color="text.secondary"
            sx={{ mb: 4, fontSize: { xs: '1rem', sm: '1.25rem' } }}
          >
            Find writers and publications on SubWire
          </Typography>
          <SearchBox
            variant="hero"
            initialQuery={q}
            onSubmitQuery={submitQuery}
          />
          {search.partial && q && (
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ display: 'block', mt: 1.5 }}
            >
              Showing matches from the newest {INDEX_CAP} publications plus a
              server search
            </Typography>
          )}
        </Container>
      </PageHeader>

      {q && (
        <Box
          sx={{
            bgcolor: 'background.paper',
            borderBottom: 1,
            borderColor: 'divider',
          }}
        >
          <Container maxWidth="lg" sx={{ px: { xs: 2, sm: 3 } }}>
            <Tabs
              value={tab}
              onChange={(_, value: TabValue) =>
                updateParams({ tab: value === 'all' ? null : value })
              }
              // Three tabs fit from the small breakpoint up; a scrollable
              // strip there can flash its arrows while the page measures.
              variant={isPhone ? 'scrollable' : 'standard'}
              scrollButtons="auto"
              allowScrollButtonsMobile
              sx={{
                '& .MuiTab-root': {
                  textTransform: 'none',
                  fontWeight: 500,
                  fontSize: { xs: '0.875rem', sm: '1rem' },
                  minWidth: { xs: 'auto', sm: 120 },
                  px: { xs: 2, sm: 3 },
                },
              }}
            >
              <Tab value="all" label="All" />
              <Tab value="writers" label={writersLabel} />
              <Tab value="publications" label={publicationsLabel} />
            </Tabs>
          </Container>
        </Box>
      )}

      <Container
        maxWidth="lg"
        sx={{ py: { xs: 3, sm: 6 }, px: { xs: 2, sm: 3 } }}
      >
        {indexFailed && (
          <Alert
            severity="error"
            sx={{ mb: 3 }}
            action={
              <Button color="inherit" size="small" onClick={refresh}>
                Retry
              </Button>
            }
          >
            Couldn’t load publications. Writers can still be searched.
          </Alert>
        )}
        {q && search.hiddenMatches > 0 && (
          <Alert
            severity="info"
            variant="outlined"
            sx={{ mb: 3 }}
            action={
              <Button
                color="inherit"
                size="small"
                onClick={() => navigate('/settings#hidden-publishers')}
                sx={{ textTransform: 'none', whiteSpace: 'nowrap' }}
              >
                Hidden publishers
              </Button>
            }
          >
            {search.hiddenMatches === 1
              ? '1 match is'
              : `${search.hiddenMatches} matches are`}{' '}
            from publishers you’ve hidden, so{' '}
            {search.hiddenMatches === 1 ? 'it isn’t' : 'they aren’t'} shown.
          </Alert>
        )}
        {!q
          ? renderEmptyQuery()
          : nothingFound && tab === 'all'
            ? renderNothingFound()
            : tab === 'writers'
              ? renderWriters()
              : tab === 'publications'
                ? renderPublications()
                : renderAll()}
      </Container>
    </>
  );
};
