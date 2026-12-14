import { Ref, useCallback, useEffect, useId, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Box, MenuItem, Tab, Tabs, TextField } from '@mui/material';
import {
  ChatBubbleOutline as CommentedIcon,
  FavoriteBorder as LikedIcon,
  NewReleasesOutlined as NewestIcon,
  TrendingUp as TrendingIcon,
} from '@mui/icons-material';
import {
  ListItem,
  LoaderListStatus,
  QortalMetadata,
  QortalSearchParams,
} from 'qapp-core';
import { useAtom, useAtomValue } from 'jotai';
import {
  groupOwnerPrimaryNamesAtom,
  isLoadingGroupOwnerNamesAtom,
  mySubscriptionGroupsAtom,
} from '../../state/global/profile';
import {
  DISCOVER_SORTS,
  DISCOVER_TABS,
  DiscoverSort,
  discoverSelectedTabAtom,
  isDiscoverSort,
  linkedDiscoverTab,
} from '../../state/global/discover';
import { ENTITY_ARTICLE, ENTITY_ROOT } from '../../utils/articleLabels';
import { SERVICE_DOCUMENT } from '../../constants/qdn';
import { useDiscoverSort } from '../../hooks/useDiscoverSort';
import { useGroupFeedPrefixes } from '../../hooks/useGroupFeedPrefixes';
import { useHiddenPublishers } from '../../hooks/useHiddenPublishers';
import { useIndexPrefixes } from '../../hooks/useIndexPrefixes';
import { useIsAccountLoading } from '../../hooks/useAccountStatus';
import { useListRetry } from '../../hooks/useListRetry';
import { ArticleCard } from '../ArticleCard';
import { ArticleFeedList } from '../ArticleFeedList';
import { DiscoverEmptyState } from '../DiscoverEmptyState';
import { LoaderItem } from '../LoaderState';
import { SectionHeading } from '../HomeFeed/HomeSection';

const ALL_TAB = 0;
const PUBLIC_TAB = 1;
const SUBSCRIPTIONS_TAB = 2;

const SORT_ICONS: Record<DiscoverSort, typeof NewestIcon> = {
  newest: NewestIcon,
  trending: TrendingIcon,
  liked: LikedIcon,
  commented: CommentedIcon,
};

/** The list's heading in each order */
const SORT_HEADINGS: Record<DiscoverSort, string> = {
  newest: 'Latest publications',
  trending: 'Trending publications',
  liked: 'Most liked publications',
  commented: 'Most commented publications',
};

const SortLabel = ({ sort }: { sort: DiscoverSort }) => {
  const Icon = SORT_ICONS[sort];
  return (
    <Box
      component="span"
      sx={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}
    >
      <Icon fontSize="small" sx={{ color: 'text.secondary' }} />
      {DISCOVER_SORTS.find((option) => option.value === sort)?.label}
    </Box>
  );
};

interface PublicationsFeedProps {
  /** The heading, which a link to the list scrolls to and focuses */
  headingRef?: Ref<HTMLHeadingElement | null>;
}

/**
 * Every publication, in Discover's list cards: All, Only public or Your
 * Subscriptions, newest first or ranked by readers' likes and comments. The
 * tab and the order are remembered; a link can name them for one visit
 * (`?tab=public&sort=trending`).
 */
export const PublicationsFeed = ({ headingRef }: PublicationsFeedProps) => {
  const baseId = useId();
  const headingId = `${baseId}-heading`;
  const panelId = `${baseId}-panel`;
  const tabId = (index: number) => `${baseId}-tab-${index}`;
  const prefixes = useIndexPrefixes();
  const { isHidden } = useHiddenPublishers();
  const isHiddenItem = useCallback(
    (item: QortalMetadata) => isHidden(item.name),
    [isHidden]
  );

  const [storedTab, storeTab] = useAtom(discoverSelectedTabAtom);
  const [storedSort, storeSort] = useDiscoverSort();
  // A link (Trending's "See all") can open the list on a tab and in an order
  // for this visit; choosing one here stores it and drops the link's
  const [searchParams, setSearchParams] = useSearchParams();
  const linkedTab = linkedDiscoverTab(searchParams.get('tab'));
  const selectedTab =
    linkedTab ?? (DISCOVER_TABS[storedTab] ? storedTab : ALL_TAB);
  const linkedSort = searchParams.get('sort');
  const sort = isDiscoverSort(linkedSort) ? linkedSort : storedSort;
  const dropLinked = useCallback(
    (name: 'tab' | 'sort') => {
      setSearchParams(
        (params) => {
          params.delete(name);
          return params;
        },
        // The same history entry: Back still leaves the page
        { replace: true }
      );
    },
    [setSearchParams]
  );
  const changeTab = useCallback(
    (next: number) => {
      storeTab(next);
      if (searchParams.has('tab')) dropLinked('tab');
    },
    [storeTab, searchParams, dropLinked]
  );
  const changeSort = useCallback(
    (next: DiscoverSort) => {
      storeSort(next);
      if (linkedSort !== null) dropLinked('sort');
    },
    [storeSort, linkedSort, dropLinked]
  );
  const sortRef = useRef<{ focus: () => void } | null>(null);
  const showNewest = useCallback(() => {
    changeSort('newest');
    // The button goes with the ranked list, so focus would fall back to the
    // page: move it to the order that changed
    requestAnimationFrame(() => sortRef.current?.focus());
  }, [changeSort]);

  // Only the group searches that can return anything (not one per group)
  const groupFeedPrefixes = useGroupFeedPrefixes(selectedTab !== PUBLIC_TAB);
  const isAccountLoading = useIsAccountLoading();
  const isLoadingGroupOwnerNames = useAtomValue(isLoadingGroupOwnerNamesAtom);
  const groupOwnerNames = useAtomValue(groupOwnerPrimaryNamesAtom);
  const memberGroups = useAtomValue(mySubscriptionGroupsAtom);
  // The writers whose subscribers' posts the account can read, once known
  const ownerNames =
    isLoadingGroupOwnerNames || memberGroups === null ? null : groupOwnerNames;

  // Discover's list names, which a new publication is added to at once
  // (articleQdn), before Core lists it
  const listName = `${DISCOVER_TABS[selectedTab].toUpperCase().replace(/\s+/g, '_')}_ARTICLES`;
  const listRetry = useListRetry(listName);

  const loaderList = useCallback(
    (status: LoaderListStatus) => (
      <DiscoverEmptyState
        status={status}
        selectedTab={selectedTab}
        onShowAll={() => changeTab(ALL_TAB)}
        onRetry={listRetry.retry}
        canRetry={listRetry.canRetry}
        checkForFailure={listRetry.checkForFailure}
      />
    ),
    [selectedTab, changeTab, listRetry]
  );

  const listItem = useCallback(
    (item: ListItem) => (
      <ArticleCard qortalMetadata={item.qortalMetadata} data={item.data} />
    ),
    []
  );
  // A fully encrypted post, which has no public title to show yet
  const loaderItem = useCallback(() => <LoaderItem />, []);

  const search = useMemo((): QortalSearchParams => {
    // Your Subscriptions has no public posts: a search that finds nothing,
    // as its posts come from the group searches below
    if (selectedTab === SUBSCRIPTIONS_TAB) {
      return {
        service: SERVICE_DOCUMENT,
        limit: 20,
        reverse: true,
        identifier: 'placeholder-no-public',
      };
    }
    return {
      service: SERVICE_DOCUMENT,
      limit: 20,
      reverse: true,
      identifier: prefixes?.essay || '',
      prefix: true,
    };
  }, [prefixes, selectedTab]);

  const secondaryDataSources = useMemo(():
    | { params: QortalSearchParams }[]
    | undefined => {
    if (!prefixes) return undefined;
    const sources: { params: QortalSearchParams }[] = [];

    // Public episodes, in All and Only public
    if (selectedTab !== SUBSCRIPTIONS_TAB) {
      sources.push({
        params: {
          service: SERVICE_DOCUMENT,
          identifier: prefixes.episode,
          reverse: true,
          prefix: true,
        },
      });
    }

    // Subscribers' essays and episodes, in All and Your Subscriptions
    if (
      selectedTab !== PUBLIC_TAB &&
      ownerNames &&
      ownerNames.length > 0 &&
      groupFeedPrefixes
    ) {
      const groupPrefixes = [
        ...groupFeedPrefixes.articlePrefixes,
        ...groupFeedPrefixes.episodePrefixes,
      ];
      sources.push(
        ...groupPrefixes.map((prefix) => ({
          params: {
            service: SERVICE_DOCUMENT,
            identifier: prefix,
            names: ownerNames,
            exactMatchNames: true,
            reverse: true,
            prefix: true,
          } as QortalSearchParams,
        }))
      );
    }

    return sources.length > 0 ? sources : undefined;
  }, [prefixes, selectedTab, ownerNames, groupFeedPrefixes]);

  // What the list's Retry and empty-list check search again
  useEffect(() => {
    listRetry.setListState({ search, secondaryDataSources });
  }, [listRetry, search, secondaryDataSources]);

  const heading = SORT_HEADINGS[sort];

  return (
    <Box component="section" aria-labelledby={headingId} sx={{ mb: 4 }}>
      <Box
        sx={{
          display: 'flex',
          flexDirection: { xs: 'column', sm: 'row' },
          alignItems: { xs: 'stretch', sm: 'flex-end' },
          justifyContent: 'space-between',
          gap: 1.5,
          mb: 1.5,
        }}
      >
        <SectionHeading id={headingId} ref={headingRef}>
          {heading}
        </SectionHeading>
        <TextField
          select
          size="small"
          label="Sort by"
          inputRef={sortRef}
          value={sort}
          onChange={(event) => {
            if (isDiscoverSort(event.target.value)) {
              changeSort(event.target.value);
            }
          }}
          slotProps={{
            select: {
              renderValue: (value) => (
                <SortLabel sort={value as DiscoverSort} />
              ),
            },
          }}
          // One width for every order, so the heading doesn't jump
          sx={{ width: { xs: '100%', sm: 220 }, flexShrink: 0 }}
        >
          {DISCOVER_SORTS.map((option) => (
            <MenuItem key={option.value} value={option.value}>
              <SortLabel sort={option.value} />
            </MenuItem>
          ))}
        </TextField>
      </Box>

      <Tabs
        value={selectedTab}
        onChange={(_, next: number) => changeTab(next)}
        aria-label="Which publications"
        variant="scrollable"
        scrollButtons="auto"
        allowScrollButtonsMobile
        sx={{
          mb: 3,
          borderBottom: 1,
          borderColor: 'divider',
          '& .MuiTab-root': {
            textTransform: 'none',
            fontWeight: 600,
            fontSize: { xs: '0.875rem', sm: '0.9375rem' },
            minWidth: { xs: 'auto', sm: 120 },
            px: { xs: 2, sm: 3 },
          },
        }}
      >
        {DISCOVER_TABS.map((tab, index) => (
          <Tab
            key={tab}
            label={tab}
            id={tabId(index)}
            aria-controls={panelId}
          />
        ))}
      </Tabs>

      <Box role="tabpanel" id={panelId} aria-labelledby={tabId(selectedTab)}>
        <ArticleFeedList
          key={selectedTab}
          ref={listRetry.listRef}
          styles={{ gap: 20 }}
          isLoading={
            !prefixes ||
            !groupFeedPrefixes ||
            // Tabs with subscribers' posts wait for the account's groups
            (selectedTab !== PUBLIC_TAB &&
              (isAccountLoading || ownerNames === null)) ||
            // The order is kept per account: wait for the account unless
            // the link names the order
            (!isDiscoverSort(linkedSort) && isAccountLoading)
          }
          retryAttempts={3}
          listName={listName}
          direction="VERTICAL"
          disableVirtualization
          disablePagination
          returnType="JSON"
          loaderList={loaderList}
          entityParams={
            selectedTab === SUBSCRIPTIONS_TAB
              ? undefined
              : { entityType: ENTITY_ARTICLE, parentId: ENTITY_ROOT }
          }
          search={search}
          listItem={listItem}
          loaderItem={loaderItem}
          filterDuplicateIdentifiers={{ enabled: true }}
          secondaryDataSources={secondaryDataSources}
          hideItem={isHiddenItem}
          rankBy={sort === 'newest' ? null : sort}
          onShowNewest={showNewest}
        />
      </Box>
    </Box>
  );
};
