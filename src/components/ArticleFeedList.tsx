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
import { Box, Button, CircularProgress, Typography } from '@mui/material';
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
 * A vertical list of article cards that renders from search results right
 * away and loads each article's JSON only when its card is about to be seen.
 */
export const ArticleFeedList = ({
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
  ref,
  hideItem,
}: ArticleFeedListProps) => {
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

  const sources = useMemo(() => {
    if (isWaiting) return null;
    const identifier = search.identifier || builtIdentifier;
    if (!identifier) return null;
    return [
      { ...search, identifier },
      ...(secondaryDataSources ?? []).map((source) => source.params),
    ];
  }, [isWaiting, search, builtIdentifier, secondaryDataSources]);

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

  // Set in an effect, as ResourceListDisplay does: useListRetry forgets the
  // old handle in a layout effect when the list changes, before this runs.
  useEffect(() => {
    if (!ref) return;
    const handle: ResourceListHandle = { resetSearch };
    if (typeof ref === 'function') ref(handle);
    else ref.current = handle;
  }, [ref, resetSearch]);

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
