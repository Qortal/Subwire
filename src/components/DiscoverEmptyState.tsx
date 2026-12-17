import { Button } from '@mui/material';
import { LoaderListStatus } from 'qapp-core';
import { LoaderState } from './LoaderState';

const SUBSCRIPTIONS_TAB = 2;

interface DiscoverEmptyStateProps {
  status: LoaderListStatus;
  searchQuery?: string;
  selectedTab: number;
  onClearSearch?: () => void;
  onShowAll: () => void;
  // Passed on to LoaderState: Retry for a slow or failed list
  onRetry?: () => void;
  canRetry?: () => boolean;
  checkForFailure?: () => Promise<boolean>;
}

const actionSx = { textTransform: 'none', fontWeight: 600, borderRadius: 5 };

// Loading and empty states for the Discover list, with copy that matches
// what the reader is looking at (a search, the Subscriptions tab or the feed).
export function DiscoverEmptyState({
  status,
  searchQuery,
  selectedTab,
  onClearSearch,
  onShowAll,
  onRetry,
  canRetry,
  checkForFailure,
}: DiscoverEmptyStateProps) {
  const retryProps = { onRetry, canRetry, checkForFailure };

  if (searchQuery) {
    return (
      <LoaderState
        {...retryProps}
        status={status}
        emptyIcon="🔍"
        emptyTitle={`No results for “${searchQuery}”`}
        emptyMessage="Try different words, or clear the search to see everything."
        emptyAction={
          <Button
            variant="outlined"
            onClick={() => onClearSearch?.()}
            sx={actionSx}
          >
            Clear search
          </Button>
        }
      />
    );
  }

  if (selectedTab === SUBSCRIPTIONS_TAB) {
    return (
      <LoaderState
        {...retryProps}
        status={status}
        emptyIcon="📬"
        emptyTitle="Nothing from your subscriptions yet"
        emptyMessage="When you subscribe to an author, their subscriber-only posts show up here."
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
      {...retryProps}
      status={status}
      emptyIcon="📝"
      emptyTitle="No articles yet"
      emptyMessage="Be the first to publish an article!"
    />
  );
}
