import { useCallback, useSyncExternalStore } from 'react';
import { useGlobal } from 'qapp-core';
import { ensureIndex, getIndexState, subscribe } from '../utils/searchIndex';

/**
 * The shared publication search index. It loads lazily: call `ensure()` on
 * the first focus of a search field or when a search-heavy page mounts.
 */
export function useSearchIndex() {
  const { identifierOperations } = useGlobal();
  const state = useSyncExternalStore(subscribe, getIndexState);

  const ensure = useCallback(() => {
    if (identifierOperations) void ensureIndex(identifierOperations);
  }, [identifierOperations]);

  const refresh = useCallback(() => {
    if (identifierOperations) {
      void ensureIndex(identifierOperations, { force: true });
    }
  }, [identifierOperations]);

  return {
    snapshot: state.snapshot,
    status: state.status,
    error: state.error,
    loading: state.loading,
    ensure,
    refresh,
  };
}
