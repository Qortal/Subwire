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
import { ArticleCard } from './ArticleCard';
import { LoaderItem, LoaderState } from './LoaderState';
import { feedScrollKey, useArticleFeed } from '../hooks/useArticleFeed';
import type { ResourceListHandle } from '../hooks/useListRetry';
import {
  usePublicationWindow,
  WINDOW_SIZE,
} from '../hooks/usePublicationWindow';
import { rankPublications, type RankMode } from '../utils/engagementRank';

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

function useFeedScrollRestore(listName: string, canRestore: boolean) {
  // Read before the cleanup below can overwrite it.
  const savedPosition = useMemo(
    () => Number(sessionStorage.getItem(feedScrollKey(listName))) || 0,
    [listName]
  );
  const restoredListRef = useRef<string | null>(null);

  useEffect(() => {
    if (!canRestore || restoredListRef.current === listName) return;
    restoredListRef.current = listName;
    if (savedPosition > 0) window.scrollTo(0, savedPosition);
  }, [listName, canRestore, savedPosition]);

  // A layout cleanup runs while the list is still on the page, before the
  // next page can change the scroll position.
  useLayoutEffect(
    () => () => {
      sessionStorage.setItem(feedScrollKey(listName), String(window.scrollY));
    },
    [listName]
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
    isRestored,
    resetSearch,
  } = useArticleFeed({
    listName,
    sources,
    pageSize: search.limit || 20,
    dedupeByIdentifier: !!filterDuplicateIdentifiers?.enabled,
  });

  useListHandle(ref, resetSearch);

  useFeedScrollRestore(listName, isRestored && items.length > 0);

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

  useFeedScrollRestore(rankedName, isRestored && !!ranked?.items.length);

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
