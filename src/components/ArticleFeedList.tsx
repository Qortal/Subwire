import {
  memo,
  ReactNode,
  Ref,
  RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Box,
  Button,
  CircularProgress,
  IconButton,
  Tooltip,
  Typography,
} from '@mui/material';
import { InfoOutlined as InfoIcon } from '@mui/icons-material';
import {
  ListItem,
  LoaderListStatus,
  QortalMetadata,
  QortalSearchParams,
  useGlobal,
  usePublish,
} from 'qapp-core';
import { useLocation, useNavigationType } from 'react-router-dom';
import { ArticleCard } from './ArticleCard';
import { LoaderItem, LoaderState } from './LoaderState';
import { feedScrollKey, useArticleFeed } from '../hooks/useArticleFeed';
import type { ResourceListHandle } from '../hooks/useListRetry';
import {
  usePublicationWindow,
  WINDOW_SIZE,
} from '../hooks/usePublicationWindow';
import { rankPublications, type RankMode } from '../utils/engagementRank';
import { hasNavigatedSinceLoad } from '../utils/navigationHistory';

// Cards start loading their article this far before they scroll into view.
const CARD_PRELOAD_MARGIN = '600px 0px';

function useHasBeenNearViewport(ref: RefObject<HTMLElement | null>) {
  const [isNear, setIsNear] = useState(
    () => typeof IntersectionObserver === 'undefined'
  );

  useEffect(() => {
    const element = ref.current;
    if (isNear || !element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: CARD_PRELOAD_MARGIN }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, isNear]);

  return isNear;
}

interface ArticleFeedItemProps {
  item: QortalMetadata;
  index: number;
  listItem: (item: ListItem, index: number) => ReactNode;
  loaderItem?: (status: 'LOADING' | 'ERROR') => ReactNode;
  retryAttempts: number;
}

export const ArticleFeedItem = memo(function ArticleFeedItem({
  item,
  index,
  listItem,
  loaderItem,
  retryAttempts,
}: ArticleFeedItemProps) {
  const ref = useRef<HTMLDivElement>(null);
  const isNear = useHasBeenNearViewport(ref);
  const resourceToFetch = useMemo(
    () => ({
      service: item.service,
      name: item.name,
      identifier: item.identifier,
    }),
    [item.service, item.name, item.identifier]
  );
  // Goes through qapp-core's publish cache, so the article page opens
  // without downloading the article again.
  const { resource, hasResource, error } = usePublish(
    retryAttempts,
    'JSON',
    resourceToFetch,
    !isNear
  );
  const data = resource?.data;
  const hasFailed = isNear && !data && (hasResource === false || !!error);
  const title = item.metadata?.title;
  const subtitle = item.metadata?.description;

  const content = useMemo(() => {
    if (data) return listItem({ qortalMetadata: item, data }, index);
    // Fully encrypted articles have no public title to show yet.
    if (!title) {
      const status = hasFailed ? 'ERROR' : 'LOADING';
      return loaderItem ? loaderItem(status) : <LoaderItem />;
    }
    return (
      <ArticleCard
        qortalMetadata={item}
        data={{ title, subtitle, content: '' }}
        isPreview={!hasFailed}
      />
    );
  }, [data, listItem, item, index, title, subtitle, hasFailed, loaderItem]);

  return (
    <div ref={ref} style={{ width: '100%' }}>
      {content}
    </div>
  );
});

// The navigations whose place a list has restored. One restore for each Back
// or Forward: a list that mounts later without a navigation (another tab or
// order) leaves the page where the reader is. Each navigation has its own
// location object, even when it returns to the same history entry.
const restoredLocations = new WeakSet<object>();

interface SavedPlace {
  /** The page's scroll position */
  y: number;
  /** Where the list began on the page then, if it was showing */
  listTop: number | null;
}

function readSavedPlace(listName: string): SavedPlace | null {
  const saved = sessionStorage.getItem(feedScrollKey(listName));
  if (!saved) return null;
  try {
    const place: unknown = JSON.parse(saved);
    // Kept as a bare number before
    if (typeof place === 'number') return { y: place, listTop: null };
    if (place && typeof place === 'object') {
      const { y, listTop } = place as Partial<SavedPlace>;
      if (typeof y === 'number') {
        return { y, listTop: typeof listTop === 'number' ? listTop : null };
      }
    }
  } catch {
    // Unreadable: start at the top
  }
  return null;
}

const pageTop = (element: HTMLElement | null) =>
  element ? element.getBoundingClientRect().top + window.scrollY : null;

// Lists put the reader back themselves, so the history entries they show on
// opt out of the browser's own restore. It would come a moment later and
// undo theirs whenever something above the list has changed size since.
// Counted, in case a page shows more than one list.
let shownLists = 0;

function useOwnScrollRestore() {
  useEffect(() => {
    if (!('scrollRestoration' in window.history)) return;
    shownLists += 1;
    window.history.scrollRestoration = 'manual';
    return () => {
      shownLists -= 1;
      // A link has added the next page's entry by now, with this setting
      // copied: pages without a list keep the browser's restore
      if (shownLists === 0) window.history.scrollRestoration = 'auto';
    };
  }, []);
}

/**
 * Puts the reader back where they were in the list when they come back to
 * it (Back or Forward). At once, as the browser would, which stands even if
 * the list stays empty or can't load; then again once the cards show
 * (`isShown`), measured from the list. A list loaded again, as it was left
 * long ago, gets the same place as the best guess.
 */
function useFeedScrollRestore(
  listName: string,
  isShown: boolean,
  listRef: RefObject<HTMLElement | null>
) {
  useOwnScrollRestore();
  // Read before the cleanup below can overwrite it.
  const savedPlace = useMemo(() => readSavedPlace(listName), [listName]);
  const location = useLocation();
  const navigationType = useNavigationType();
  // Only coming back (Back or Forward) returns to the old place. A link, the
  // logo or Explore opens the page at its top, or where it was sent. Loading
  // the app is a POP too, but not a return.
  const [arrival] = useState(() => ({
    isReturn:
      navigationType === 'POP' &&
      (location.key !== 'default' || hasNavigatedSinceLoad()),
    location,
  }));
  const hasArrivedRef = useRef(false);
  // The list that puts the reader back again once its cards show
  const pendingListRef = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (hasArrivedRef.current) return;
    hasArrivedRef.current = true;
    if (!arrival.isReturn || restoredLocations.has(arrival.location)) return;
    restoredLocations.add(arrival.location);
    pendingListRef.current = listName;
    // The page may still be shorter than it was, while the list loads
    window.scrollTo(0, savedPlace?.y ?? 0);
  }, [arrival, listName, savedPlace]);

  useLayoutEffect(() => {
    if (!isShown || pendingListRef.current !== listName) return;
    pendingListRef.current = null;
    // At the top, the reader stays there
    if (!savedPlace || savedPlace.y <= 0) return;
    // Measured from the list, so the reader finds the same cards when a
    // section above it has grown or appeared since (Home's Continue reading
    // gets the article they opened)
    const listTop = pageTop(listRef.current);
    const moved =
      listTop !== null && savedPlace.listTop !== null
        ? listTop - savedPlace.listTop
        : 0;
    window.scrollTo(0, Math.max(0, savedPlace.y + moved));
  }, [listName, isShown, savedPlace, listRef]);

  // Where the reader is, from scroll events. They stop counting once a Back
  // or Forward starts: it renders in a transition, so the browser may put in
  // the next page's scroll place before this list's cleanup runs.
  const [reader] = useState(() => ({ y: 0, isLeaving: false }));
  useEffect(() => {
    reader.y = window.scrollY;
    const onScroll = () => {
      if (!reader.isLeaving) reader.y = window.scrollY;
    };
    const onPopState = () => {
      reader.isLeaving = true;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('popstate', onPopState);
    };
  }, [reader]);
  // A Back or Forward that kept this list on the page
  useEffect(() => {
    reader.isLeaving = false;
    reader.y = window.scrollY;
  }, [reader, location.key]);

  // A layout cleanup runs while the list is still on the page. After a link
  // the scroll position is still the reader's; after Back or Forward, the
  // one from before it.
  useLayoutEffect(
    () => () => {
      const place: SavedPlace = {
        y: reader.isLeaving ? reader.y : window.scrollY,
        // On the page, so scrolling doesn't change it
        listTop: pageTop(listRef.current),
      };
      sessionStorage.setItem(feedScrollKey(listName), JSON.stringify(place));
    },
    [listName, listRef, reader]
  );
}

function LoadMoreTrigger({
  onVisible,
  isLoading,
}: {
  onVisible: () => void;
  isLoading: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const onVisibleRef = useRef(onVisible);
  onVisibleRef.current = onVisible;

  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onVisibleRef.current();
        }
      },
      { rootMargin: CARD_PRELOAD_MARGIN }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [isLoading]);

  return (
    <Box
      ref={ref}
      sx={{ display: 'flex', justifyContent: 'center', minHeight: 50 }}
    >
      {isLoading && <CircularProgress size={32} />}
    </Box>
  );
}

function LoadMoreError({
  onRetry,
  isFirstPage,
}: {
  onRetry: () => void;
  isFirstPage: boolean;
}) {
  return (
    <Box
      role="alert"
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexWrap: 'wrap',
        gap: 1,
        minHeight: 50,
        py: 1,
      }}
    >
      <Typography variant="body2" color="text.secondary">
        {isFirstPage ? "Couldn't load publications" : "Couldn't load more"}
      </Typography>
      <Button size="small" variant="outlined" onClick={onRetry}>
        Retry
      </Button>
    </Box>
  );
}

interface ArticleFeedListProps {
  listName: string;
  search: QortalSearchParams;
  secondaryDataSources?: { params: QortalSearchParams }[];
  entityParams?: { entityType: string; parentId?: string | null };
  listItem: (item: ListItem, index: number) => ReactNode;
  loaderItem?: (status: 'LOADING' | 'ERROR') => ReactNode;
  loaderList?: (status: LoaderListStatus) => ReactNode;
  isLoading?: boolean;
  retryAttempts?: number;
  styles?: { gap?: number };
  filterDuplicateIdentifiers?: { enabled: boolean };
  /** Leaves loaded items out of the list, such as hidden publishers' */
  hideItem?: (item: QortalMetadata) => boolean;
  /**
   * Ranks the newest publications by readers' likes and comments instead of
   * listing every one, newest first.
   */
  rankBy?: RankMode | null;
  /** Offered where a ranked list ends */
  onShowNewest?: () => void;
  // Accepted so this can stand in for qapp-core's ResourceListDisplay; the
  // feed is always a vertical, non-virtualized list of JSON articles.
  direction?: 'VERTICAL';
  disableVirtualization?: boolean;
  disablePagination?: boolean;
  returnType?: 'JSON';
  // Like ResourceListDisplay's ref: gets { resetSearch } once mounted
  ref?: Ref<ResourceListHandle | null>;
}

/**
 * Gives a list's ref { resetSearch }, in an effect as ResourceListDisplay
 * does: useListRetry forgets the old handle in a layout effect when the list
 * changes, before this runs.
 */
function useListHandle(
  ref: Ref<ResourceListHandle | null> | undefined,
  resetSearch: () => void
) {
  useEffect(() => {
    if (!ref) return;
    const handle: ResourceListHandle = { resetSearch };
    if (typeof ref === 'function') ref(handle);
    else ref.current = handle;
  }, [ref, resetSearch]);
}

/** The searches a list merges, or null while waiting. */
function useFeedSources(
  search: QortalSearchParams,
  secondaryDataSources: { params: QortalSearchParams }[] | undefined,
  entityParams: ArticleFeedListProps['entityParams'],
  isWaiting: boolean
) {
  const { identifierOperations } = useGlobal();
  const [builtIdentifier, setBuiltIdentifier] = useState<string | null>(null);
  const entityType = entityParams?.entityType;
  const parentId = entityParams?.parentId ?? null;

  // Like ResourceListDisplay: an empty search identifier is built from the
  // entity params.
  useEffect(() => {
    if (search.identifier || !entityType) return;
    let active = true;
    identifierOperations
      .buildSearchPrefix(entityType, parentId)
      .then((prefix: string) => {
        if (active) setBuiltIdentifier(prefix || null);
      })
      .catch((error: unknown) => {
        console.error('Failed to build search prefix:', error);
      });
    return () => {
      active = false;
    };
  }, [search.identifier, entityType, parentId, identifierOperations]);

  return useMemo(() => {
    if (isWaiting) return null;
    const identifier = search.identifier || builtIdentifier;
    if (!identifier) return null;
    return [
      { ...search, identifier },
      ...(secondaryDataSources ?? []).map((source) => source.params),
    ];
  }, [isWaiting, search, builtIdentifier, secondaryDataSources]);
}

/**
 * A vertical list of article cards that renders from search results right
 * away and loads each article's JSON only when its card is about to be seen.
 */
const NewestFeedList = ({
  listName,
  search,
  secondaryDataSources,
  entityParams,
  listItem,
  loaderItem,
  loaderList,
  isLoading: isWaiting = false,
  retryAttempts = 2,
  styles,
  filterDuplicateIdentifiers,
  hideItem,
  ref,
}: ArticleFeedListProps) => {
  const sources = useFeedSources(
    search,
    secondaryDataSources,
    entityParams,
    isWaiting
  );

  const {
    items,
    isLoading,
    isLoadingMore,
    hasMore,
    loadError,
    loadMore,
    resetSearch,
  } = useArticleFeed({
    listName,
    sources,
    pageSize: search.limit || 20,
    dedupeByIdentifier: !!filterDuplicateIdentifiers?.enabled,
  });

  useListHandle(ref, resetSearch);

  const listRef = useRef<HTMLDivElement>(null);
  useFeedScrollRestore(listName, !isLoading && items.length > 0, listRef);

  const shownItems = useMemo(
    () => (hideItem ? items.filter((item) => !hideItem(item)) : items),
    [items, hideItem]
  );

  // A failed first page shows the retry row instead of "No results". When
  // everything loaded so far is hidden, the list keeps loading more.
  const canRetry = hasMore && (loadError || isLoadingMore);
  const canLoadPastHidden = hasMore && items.length > 0;
  if (
    isLoading ||
    (shownItems.length === 0 && !canRetry && !canLoadPastHidden)
  ) {
    const status: LoaderListStatus = isLoading ? 'LOADING' : 'NO_RESULTS';
    if (loaderList) return <>{loaderList(status)}</>;
    return <LoaderState status={status} />;
  }

  return (
    <Box
      ref={listRef}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: `${styles?.gap ?? 1}px`,
        width: '100%',
      }}
    >
      {shownItems.map((item, index) => (
        <ArticleFeedItem
          key={`${item.name}-${item.service}-${item.identifier}`}
          item={item}
          index={index}
          listItem={listItem}
          loaderItem={loaderItem}
          retryAttempts={retryAttempts}
        />
      ))}
      {hasMore &&
        (loadError && !isLoadingMore ? (
          <LoadMoreError onRetry={loadMore} isFirstPage={items.length === 0} />
        ) : (
          <LoadMoreTrigger onVisible={loadMore} isLoading={isLoadingMore} />
        ))}
    </Box>
  );
};

const RANKED_PAGE_SIZE = 20;

interface RankedPaging {
  /** The window the count belongs to */
  loadedAt: number;
  count: number;
}

// How far each ranked list was shown when it was left, so coming back to it
// finds the same cards and scroll position
const rankedPaging = new Map<string, RankedPaging>();

const RANK_RULES =
  "Each reader counts once. Authors' own likes and comments don't count, and neither do deleted or hidden comments.";

const rankNote = (rankBy: RankMode, days: number | null, size: number) => {
  if (rankBy === 'trending') {
    return `Publications from the last ${days} days that readers liked or commented on. Newer ones count for more.`;
  }
  const order = rankBy === 'liked' ? 'most liked' : 'most commented';
  return size < WINDOW_SIZE
    ? `All publications, ${order} first.`
    : `The newest ${size} publications, ${order} first.`;
};

const rankEnd = (rankBy: RankMode, days: number | null, size: number) => {
  if (rankBy === 'trending') {
    return `That's everything trending from the last ${days} days.`;
  }
  return size < WINDOW_SIZE
    ? null
    : `Only the newest ${size} are sorted. Older ones are under Newest.`;
};

/**
 * The newest publications (up to WINDOW_SIZE) ranked by readers' likes and
 * comments. Ranking needs only search metadata and the shared like and
 * comment searches; cards still load their article as they come into view.
 * The ranked list is shown a page at a time.
 */
const RankedFeedList = ({
  listName,
  search,
  secondaryDataSources,
  entityParams,
  listItem,
  loaderItem,
  loaderList,
  isLoading: isWaiting = false,
  retryAttempts = 2,
  styles,
  hideItem,
  rankBy,
  onShowNewest,
  ref,
}: ArticleFeedListProps & { rankBy: RankMode }) => {
  const sources = useFeedSources(
    search,
    secondaryDataSources,
    entityParams,
    isWaiting
  );
  const { status, window: loaded, retry } = usePublicationWindow(sources);
  useListHandle(ref, retry);
  const ranked = useMemo(() => {
    if (!loaded) return null;
    const shown = hideItem
      ? loaded.publications.filter((publication) => !hideItem(publication.item))
      : loaded.publications;
    return rankPublications(rankBy, shown, loaded.loadedAt);
  }, [loaded, hideItem, rankBy]);

  // Keyed by mode too: each mode remounts this list
  const rankedName = `${listName}_${rankBy.toUpperCase()}`;
  // Coming back to the same window shows as many cards as before
  const [left] = useState(() => rankedPaging.get(rankedName));
  const isRestored = !!loaded && left?.loadedAt === loaded.loadedAt;
  const [paging, setPaging] = useState<RankedPaging | null>(null);
  const count =
    loaded && paging?.loadedAt === loaded.loadedAt
      ? paging.count
      : isRestored && left
        ? left.count
        : RANKED_PAGE_SIZE;

  const pagingRef = useRef<RankedPaging | null>(null);
  pagingRef.current = loaded ? { loadedAt: loaded.loadedAt, count } : null;
  useLayoutEffect(
    () => () => {
      if (pagingRef.current) rankedPaging.set(rankedName, pagingRef.current);
      else rankedPaging.delete(rankedName);
    },
    [rankedName]
  );

  const listRef = useRef<HTMLDivElement>(null);
  useFeedScrollRestore(rankedName, !!ranked?.items.length, listRef);

  const showMore = () => {
    if (loaded) {
      setPaging({ loadedAt: loaded.loadedAt, count: count + RANKED_PAGE_SIZE });
    }
  };

  if (status === 'error') {
    return <LoadMoreError onRetry={retry} isFirstPage />;
  }
  if (!loaded || !ranked) {
    return loaderList ? (
      <>{loaderList('LOADING')}</>
    ) : (
      <LoaderState status="LOADING" />
    );
  }

  const size = loaded.publications.length;
  const endNote = rankEnd(rankBy, ranked.days, size);
  if (ranked.items.length === 0) {
    const nothingTrends = rankBy === 'trending' && size > 0;
    if (!nothingTrends) {
      return loaderList ? (
        <>{loaderList('NO_RESULTS')}</>
      ) : (
        <LoaderState status="NO_RESULTS" />
      );
    }
    return (
      <Box sx={{ textAlign: 'center', pb: 4 }}>
        <LoaderState
          status="NO_RESULTS"
          emptyIcon="📈"
          emptyTitle="Nothing is trending yet"
          emptyMessage={`None of the publications from the last ${ranked.days} days has likes or comments from readers yet.`}
        />
        {onShowNewest && (
          <Button
            variant="outlined"
            onClick={onShowNewest}
            sx={{ textTransform: 'none', fontWeight: 600 }}
          >
            Show newest first
          </Button>
        )}
      </Box>
    );
  }

  return (
    <Box
      ref={listRef}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: `${styles?.gap ?? 1}px`,
        width: '100%',
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 0.5,
          // Closer to the heading above than to the cards below
          mt: -2,
        }}
      >
        <Typography variant="body2" color="text.secondary">
          {rankNote(rankBy, ranked.days, size)}
        </Typography>
        <Tooltip
          title={RANK_RULES}
          arrow
          describeChild
          enterTouchDelay={0}
          leaveTouchDelay={6000}
        >
          <IconButton
            size="small"
            aria-label="How this order works"
            sx={{ color: 'text.secondary', flexShrink: 0 }}
          >
            <InfoIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Box>
      {ranked.items.slice(0, count).map((publication, index) => (
        <ArticleFeedItem
          key={`${publication.item.name}-${publication.item.service}-${publication.item.identifier}`}
          item={publication.item}
          index={index}
          listItem={listItem}
          loaderItem={loaderItem}
          retryAttempts={retryAttempts}
        />
      ))}
      {count < ranked.items.length ? (
        // A new trigger per page, so it fires again if it is still in view
        <LoadMoreTrigger key={count} onVisible={showMore} isLoading={false} />
      ) : (
        endNote && (
          <Box sx={{ textAlign: 'center', py: 2 }}>
            <Typography variant="body2" color="text.secondary">
              {endNote}
            </Typography>
            {onShowNewest && (
              <Button
                size="small"
                onClick={onShowNewest}
                sx={{ mt: 1, textTransform: 'none', fontWeight: 600 }}
              >
                Show newest first
              </Button>
            )}
          </Box>
        )
      )}
    </Box>
  );
};

/**
 * Article cards, newest first from as many pages as the reader scrolls
 * through, or, with `rankBy`, the newest ones ranked by readers' likes and
 * comments.
 */
export const ArticleFeedList = (props: ArticleFeedListProps) =>
  props.rankBy ? (
    <RankedFeedList key={props.rankBy} {...props} rankBy={props.rankBy} />
  ) : (
    <NewestFeedList {...props} />
  );
