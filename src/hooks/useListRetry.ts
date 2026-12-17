import { useGlobal } from 'qapp-core';
import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { didListSearchFail } from '../utils/listSearchCheck';

type SearchParams = { service?: string; identifier?: string };

interface ListState {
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
 * Retry and failure check for a qapp-core ResourceListDisplay named
 * `listName`. Pass `listRef` as the list's `ref`, and keep the list's current
 * search in `setListState`. The returned object stays the same between renders.
 */
export function useListRetry(listName: string) {
  const { lists } = useGlobal();
  const listRef = useRef<ResourceListHandle | null>(null);
  const stateRef = useRef<ListState>({});
  const listNameRef = useRef(listName);
  const listsRef = useRef(lists);

  // The list sets its ref in an effect once it is mounted, and never clears
  // it. Forget the old list's handle when the list changes, before the new
  // list's effect runs, so a list that isn't mounted yet has no handle.
  useLayoutEffect(() => {
    listNameRef.current = listName;
    listRef.current = null;
  }, [listName]);

  useLayoutEffect(() => {
    listsRef.current = lists;
  }, [lists]);

  const setListState = useCallback((state: ListState) => {
    stateRef.current = state;
  }, []);

  // Until the list is mounted (while the page is still building its search),
  // Retry would do nothing, so don't offer it.
  const canRetry = useCallback(() => !!listRef.current?.resetSearch, []);

  const retry = useCallback(() => {
    const list = listRef.current;
    if (!list?.resetSearch) return;
    // resetSearch clears only the primary search's cache. Clear the secondary
    // sources' cache too, so a retry really searches them again.
    const deleteList = listsRef.current?.deleteList;
    if (deleteList) {
      for (const source of stateRef.current.secondaryDataSources || []) {
        deleteList(`${listNameRef.current}-s-${source?.priority}`);
      }
    }
    list.resetSearch();
  }, []);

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
