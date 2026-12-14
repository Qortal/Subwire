import { Button } from '@mui/material';
import { LoaderListStatus } from 'qapp-core';
import { LoaderState } from './LoaderState';

const SUBSCRIPTIONS_TAB = 2;

interface DiscoverEmptyStateProps {
  status: LoaderListStatus;
  searchQuery: string;
  selectedTab: number;
  hasSubscriptions: boolean;
  onClearSearch: () => void;
  onShowAll: () => void;
}

const actionSx = { textTransform: 'none', fontWeight: 600, borderRadius: 5 };

// Loading and empty states for the Discover list, with copy that matches
// what the reader is looking at (a search, the Subscriptions tab or the feed).
export function DiscoverEmptyState({
  status,
  searchQuery,
  selectedTab,
  hasSubscriptions,
  onClearSearch,
  onShowAll,
}: DiscoverEmptyStateProps) {
  if (searchQuery) {
    return (
      <LoaderState
        status={status}
        emptyIcon="🔍"
        emptyTitle={`No results for “${searchQuery}”`}
        emptyMessage="Try different words, or clear the search to see everything."
        emptyAction={
          <Button variant="outlined" onClick={onClearSearch} sx={actionSx}>
            Clear search
          </Button>
        }
      />
    );
  }

  if (selectedTab === SUBSCRIPTIONS_TAB) {
    return (
      <LoaderState
        status={status}
        emptyIcon="📬"
        emptyTitle={
          hasSubscriptions
            ? 'Nothing from your subscriptions yet'
            : "You're not subscribed to anyone yet"
        }
        emptyMessage={
          hasSubscriptions
            ? 'Subscriber-only posts from the authors you subscribe to will show up here.'
            : 'Subscribe to an author to see their subscriber-only posts here.'
        }
        emptyAction={
          <Button variant="outlined" onClick={onShowAll} sx={actionSx}>
            Browse all publications
          </Button>
        }
      />
    );
  }

  return (
    <LoaderState
      status={status}
      emptyIcon="📝"
      emptyTitle="No articles yet"
      emptyMessage="Be the first to publish an article!"
    />
  );
}
