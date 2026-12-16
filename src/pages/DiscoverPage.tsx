import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { styled } from '@mui/material/styles';
import { Container, Typography, Box, Tabs, Tab, Skeleton } from '@mui/material';
import {
  useGlobal,
  QortalMetadata,
  QortalSearchParams,
  LoaderListStatus,
} from 'qapp-core';
import { useAtom, useAtomValue } from 'jotai';
import {
  groupOwnerPrimaryNamesAtom,
  isLoadingGroupOwnerNamesAtom,
  mySubscriptionGroupsAtom,
} from '../state/global/profile';
import { ArticleCard } from '../components/ArticleCard';
import { ArticleFeedList } from '../components/ArticleFeedList';
import { ScrollToTop } from '../components/ScrollToTop';
import { LoaderItem } from '../components/LoaderState';
import { DiscoverEmptyState } from '../components/DiscoverEmptyState';
import { useGroupFeedPrefixes } from '../hooks/useGroupFeedPrefixes';
import { useIsAccountLoading } from '../hooks/useAccountStatus';
import { SearchBox } from '../components/search/SearchBox';
import { WriterChips } from '../components/search/WriterResultCard';
import { useSearchIndex } from '../hooks/useSearchIndex';
import { useHiddenPublishers } from '../hooks/useHiddenPublishers';
import { topAuthors } from '../utils/searchWriters';
import {
  ENTITY_ROOT,
  ENTITY_ARTICLE,
  ENTITY_EPISODE,
} from '../utils/articleLabels';
import { SERVICE_DOCUMENT } from '../constants/qdn';
import { useListRetry } from '../hooks/useListRetry';
import {
  DISCOVER_TABS,
  discoverSelectedTabAtom as selectedTabAtom,
} from '../state/global/discover';

const PageHeader = styled(Box)(({ theme }) => ({
  backgroundColor: theme.palette.background.paper,
  padding: theme.spacing(6, 0, 4),
  borderBottom: `1px solid ${theme.palette.divider}`,
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(3, 0, 2),
  },
}));

const tabs = DISCOVER_TABS;

const WRITER_CHIPS = 6;
// Roughly the widths of real name chips, so the placeholder wraps like them.
const WRITER_CHIP_WIDTHS = [128, 104, 150, 116, 96, 138];

const WriterChipsSkeleton = () => (
  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }} aria-hidden>
    {WRITER_CHIP_WIDTHS.slice(0, WRITER_CHIPS).map((width, i) => (
      <Skeleton
        key={i}
        variant="rounded"
        width={width}
        height={32}
        sx={{ borderRadius: '8px' }}
      />
    ))}
  </Box>
);

export const DiscoverPage = () => {
  const { identifierOperations } = useGlobal();
  const { snapshot: searchIndex, status: searchIndexStatus } = useSearchIndex();
  const { hidden: hiddenPublishers, isHidden } = useHiddenPublishers();
  const activeWriters = useMemo(
    () =>
      topAuthors(searchIndex, WRITER_CHIPS + hiddenPublishers.length)
        .filter((author) => !isHidden(author.name))
        .slice(0, WRITER_CHIPS),
    [searchIndex, hiddenPublishers.length, isHidden]
  );
  const isHiddenItem = useCallback(
    (item: QortalMetadata) => isHidden(item.name),
    [isHidden]
  );
  // Keep the row's space while the index loads, so the list below doesn't
  // jump when the chips arrive. Hide it only when there's nothing to show.
  const showWriters = searchIndex
    ? activeWriters.length > 0
    : searchIndexStatus !== 'error';
  const [selectedTab, setSelectedTab] = useAtom(selectedTabAtom);
  const [searchPrefix, setSearchPrefix] = useState<string | null>(null);
  const [episodeSearchPrefix, setEpisodeSearchPrefix] = useState<string | null>(
    null
  );
  // Only the group searches that can return anything (not one per group)
  const groupFeedPrefixes = useGroupFeedPrefixes(selectedTab !== 1);
  const groupArticleSearchPrefixes = groupFeedPrefixes?.articlePrefixes ?? null;
  const groupEpisodeSearchPrefixes = groupFeedPrefixes?.episodePrefixes ?? null;

  // Access group data from atoms
  const isLoadingGroupOwnerNames = useAtomValue(isLoadingGroupOwnerNamesAtom);
  const isAccountLoading = useIsAccountLoading();
  const groupOwnerNames = useAtomValue(groupOwnerPrimaryNamesAtom);
  const memberGroups = useAtomValue(mySubscriptionGroupsAtom);
  const [primaryNamesGroup, setPrimaryNamesGroup] = useState<string[] | null>(
    null
  );

  // Track previous values to detect when they actually change
  const prevGroupOwnerNamesRef = useRef<string[] | undefined>(undefined);
  const prevSearchPrefixRef = useRef<string | null>(null);
  const prevEpisodeSearchPrefixRef = useRef<string | null>(null);
  
  // Build the search prefix for articles and episodes
  useEffect(() => {
    if (isLoadingGroupOwnerNames) return;

    const buildPrefix = async () => {
      if (!identifierOperations) return;
      if (memberGroups === null) return;

      try {
        const prefix = await identifierOperations.buildSearchPrefix(
          ENTITY_ARTICLE,
          ENTITY_ROOT
        );
        
        // Only update if prefix actually changed
        if (prefix !== prevSearchPrefixRef.current) {
          prevSearchPrefixRef.current = prefix;
          setSearchPrefix(prefix);
        }

        const episodePrefix = await identifierOperations.buildSearchPrefix(
          ENTITY_EPISODE,
          ENTITY_ROOT
        );
        
        // Only update if episode prefix actually changed
        if (episodePrefix !== prevEpisodeSearchPrefixRef.current) {
          prevEpisodeSearchPrefixRef.current = episodePrefix;
          setEpisodeSearchPrefix(episodePrefix);
        }

        // Only update if groupOwnerNames actually changed
        if (groupOwnerNames !== prevGroupOwnerNamesRef.current) {
          prevGroupOwnerNamesRef.current = groupOwnerNames;
          setPrimaryNamesGroup(groupOwnerNames);
        }
        // Group article/episode prefixes are built globally in useSubscriptionNotificationRegistration
      } catch (error) {
        console.error('Failed to build search prefix:', error);
      }
    };

    buildPrefix();
  }, [
    identifierOperations,
    isLoadingGroupOwnerNames,
    memberGroups,
    selectedTab,
  ]);

  // NOTIFICATION_ADD for subscriptions runs globally in useSubscriptionNotificationRegistration when permission is granted

  const loaderItem = useCallback(() => {
    return <LoaderItem />;
  }, []);

  const listName = `${tabs[selectedTab].toUpperCase().replace(/\s+/g, '_')}_ARTICLES`;
  const listRetry = useListRetry(listName);
  const listRetryRef = useRef(listRetry); // the same object on every render

  const loaderList = useCallback(
    (status: LoaderListStatus) => {
      return (
        <DiscoverEmptyState
          status={status}
          selectedTab={selectedTab}
          onShowAll={() => setSelectedTab(0)}
          onRetry={() => listRetryRef.current.retry()}
          canRetry={() => listRetryRef.current.canRetry()}
          checkForFailure={() => listRetryRef.current.checkForFailure()}
        />
      );
    },
    [selectedTab, setSelectedTab]
  );

  const listItem = useCallback(
    (item: { qortalMetadata: QortalMetadata; data: any }, _index: number) => {
      return (
        <ArticleCard qortalMetadata={item.qortalMetadata} data={item.data} />
      );
    },
    []
  );

  const search = useMemo((): QortalSearchParams => {
    // For "Subscriptions" tab, use a placeholder that won't match public content
    // The actual subscription content comes from secondaryDataSources
    if (selectedTab === 2) {
      return {
        service: SERVICE_DOCUMENT,
        limit: 20,
        reverse: true,
        identifier: 'placeholder-no-public',
      };
    }

    // Base search for public articles
    const baseSearch: QortalSearchParams = {
      service: SERVICE_DOCUMENT,
      limit: 20,
      reverse: true,
      identifier: searchPrefix || '',
      prefix: true,
    };

    return baseSearch;
  }, [searchPrefix, selectedTab]);

  const secondaryDataSources = useMemo((): any[] | undefined => {
    if (!episodeSearchPrefix) return undefined;

    // Tab 0: All - includes public episodes + subscription content
    // Tab 1: Only public - only public episodes, no subscription content
    // Tab 2: Subscriptions - only subscription content, no public episodes

    let dataSources: any[] = [];

    // Add public episodes for "All" and "Only public" tabs
    if (selectedTab === 0 || selectedTab === 1) {
      const episodeParams: any = {
        service: 'DOCUMENT',
        identifier: episodeSearchPrefix,
        reverse: true,
        prefix: true,
      };

      dataSources.push({
        params: episodeParams,
      });
    }

    // Add group articles and episodes for "All" and "Subscriptions" tabs
    if (
      (selectedTab === 0 || selectedTab === 2) &&
      primaryNamesGroup &&
      primaryNamesGroup.length > 0 &&
      groupArticleSearchPrefixes &&
      groupEpisodeSearchPrefixes &&
      (groupArticleSearchPrefixes.length > 0 ||
        groupEpisodeSearchPrefixes.length > 0)
    ) {
      const filteredGroupOwners = primaryNamesGroup;

      // Only add group sources if we have names to filter by
      if (filteredGroupOwners.length > 0) {
        // Add group articles
        dataSources.push(
          ...groupArticleSearchPrefixes.map((prefix) => {
            const params: any = {
              service: 'DOCUMENT' as const,
              identifier: prefix,
              names: filteredGroupOwners,
              exactMatchNames: true,
              reverse: true,
              prefix: true,
            };

            return { params };
          })
        );

        // Add group episodes
        dataSources.push(
          ...groupEpisodeSearchPrefixes.map((prefix) => {
            const params: any = {
              service: 'DOCUMENT' as const,
              identifier: prefix,
              names: filteredGroupOwners,
              exactMatchNames: true,
              reverse: true,
              prefix: true,
            };

            return { params };
          })
        );
      }
    }

    return dataSources.length > 0 ? dataSources : undefined;
  }, [
    episodeSearchPrefix,
    primaryNamesGroup,
    groupArticleSearchPrefixes,
    groupEpisodeSearchPrefixes,
    selectedTab,
  ]);

  // What the list's Retry and empty-list check search again
  useEffect(() => {
    listRetry.setListState({ search, secondaryDataSources });
  }, [listRetry, search, secondaryDataSources]);
  // Get tab title for display
  const getTabTitle = () => {
    switch (selectedTab) {
      case 0:
        return 'All Publications';
      case 1:
        return 'Public Publications';
      case 2:
        return 'Subscription Publications';
      default:
        return 'Publications';
    }
  };

  return (
    <>
      {/* Header */}
      <PageHeader>
        <Container maxWidth="lg" sx={{ px: { xs: 2, sm: 3 } }}>
          <Typography
            variant="h3"
            fontWeight={700}
            gutterBottom
            sx={{
              fontSize: { xs: '2rem', sm: '2.5rem', md: '3rem' },
              mb: { xs: 2, sm: '0.35em' },
            }}
          >
            Discover Publications
          </Typography>
          <Typography
            variant="h6"
            color="text.secondary"
            sx={{
              mb: 4,
              fontSize: { xs: '1rem', sm: '1.25rem' },
              display: { xs: 'none', sm: 'block' },
            }}
          >
            Find publications and writers that inspire you
          </Typography>

          <SearchBox variant="hero" />
          {showWriters && (
            <Box sx={{ mt: 2.5 }}>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: 'block', mb: 1, fontWeight: 600 }}
              >
                Writers on SubWire
              </Typography>
              {searchIndex ? (
                <WriterChips authors={activeWriters} />
              ) : (
                <WriterChipsSkeleton />
              )}
            </Box>
          )}
        </Container>
      </PageHeader>

      {/* Tab Navigation */}
      <Box
        sx={{
          bgcolor: 'background.paper',
          borderBottom: 1,
          borderColor: 'divider',
        }}
      >
        <Container maxWidth="lg" sx={{ px: { xs: 2, sm: 3 } }}>
          <Tabs
            value={selectedTab}
            onChange={(_, newValue) => {
              setSelectedTab(newValue);
            }}
            variant="scrollable"
            scrollButtons="auto"
            allowScrollButtonsMobile
            sx={{
              '& .MuiTab-root': {
                fontSize: { xs: '0.875rem', sm: '1rem' },
                minWidth: { xs: 'auto', sm: 120 },
                px: { xs: 2, sm: 3 },
              },
            }}
          >
            {tabs.map((tab) => (
              <Tab
                key={tab}
                label={tab}
                sx={{
                  textTransform: 'none',
                  fontWeight: 500,
                }}
              />
            ))}
          </Tabs>
        </Container>
      </Box>

      {/* Content */}
      <Container
        maxWidth="lg"
        sx={{ py: { xs: 3, sm: 6 }, px: { xs: 2, sm: 3 } }}
      >
        {/* Publication Search Results */}
        <>
          <Typography
            variant="h6"
            fontWeight={600}
            gutterBottom
            sx={{ mb: 4, fontSize: { xs: '1.125rem', sm: '1.25rem' } }}
          >
            {getTabTitle()}
          </Typography>

          <Box
            sx={{
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
              maxWidth: 900,
              margin: '0 auto',
              width: '100%',
            }}
          >
            <ArticleFeedList
              key={selectedTab}
              ref={listRetry.listRef}
              styles={{
                gap: 20,
              }}
              isLoading={
                !searchPrefix ||
                !episodeSearchPrefix ||
                !groupEpisodeSearchPrefixes ||
                !groupArticleSearchPrefixes ||
                // Tabs with subscription content wait for the account's groups
                (selectedTab !== 1 &&
                  (isAccountLoading || isLoadingGroupOwnerNames))
              }
              retryAttempts={3}
              listName={listName}
              direction="VERTICAL"
              disableVirtualization
              disablePagination
              returnType="JSON"
              loaderList={loaderList}
              entityParams={
                selectedTab === 2
                  ? undefined // Subscriptions tab uses only secondaryDataSources
                  : {
                      entityType: ENTITY_ARTICLE,
                      parentId: ENTITY_ROOT,
                    }
              }
              search={search}
              listItem={listItem}
              loaderItem={loaderItem}
              filterDuplicateIdentifiers={{
                enabled: true,
              }}
              secondaryDataSources={secondaryDataSources}
              hideItem={isHiddenItem}
            />
          </Box>
        </>
      </Container>
      <ScrollToTop />
    </>
  );
};
