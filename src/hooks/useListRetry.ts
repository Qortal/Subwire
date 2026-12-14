import { useGlobal } from 'qapp-core';
import { useCallback, useMemo, useRef } from 'react';
import { didListSearchFail } from '../utils/listSearchCheck';

type SearchParams = { service?: string; identifier?: string };

interface ListState {
  listName?: string;
  search?: SearchParams;
  secondaryDataSources?: Array<
    { params?: SearchParams; priority?: number } | undefined
  >;
}

/** What qapp-core's ResourceListDisplay puts in its `ref`. */
export interface ResourceListHandle {
  resetSearch?: () => void;
}

/**
 * Retry and failure check for a qapp-core ResourceListDisplay. Pass `listRef`
 * as the list's `ref`, and keep the list's current props in `setListState`.
 * The returned object stays the same between renders.
 */
export function useListRetry() {
  const { lists } = useGlobal();
  const listRef = useRef<ResourceListHandle | null>(null);
  const stateRef = useRef<ListState>({});

  const setListState = useCallback((state: ListState) => {
    stateRef.current = state;
  }, []);

  // The list only sets its ref once it is mounted. Until then (while the page
  // is still building its search) Retry would do nothing, so don't offer it.
  const canRetry = useCallback(() => !!listRef.current?.resetSearch, []);

  const retry = useCallback(() => {
    const list = listRef.current;
    if (!list?.resetSearch) return;
    const { listName, secondaryDataSources } = stateRef.current;
    // resetSearch clears only the primary search's cache. Clear the secondary
    // sources' cache too, so a retry really searches them again.
    if (listName && lists?.deleteList) {
      for (const source of secondaryDataSources || []) {
        lists.deleteList(`${listName}-s-${source?.priority}`);
      }
    }
    list.resetSearch();
  }, [lists]);

  const checkForFailure = useCallback(() => {
    const { search, secondaryDataSources } = stateRef.current;
    return didListSearchFail([
      search,
      ...(secondaryDataSources || []).map((source) => source?.params),
    ]);
  }, []);

  return useMemo(
    () => ({ listRef, setListState, canRetry, retry, checkForFailure }),
    [setListState, canRetry, retry, checkForFailure]
  );
}
