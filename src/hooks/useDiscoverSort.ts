import { useCallback } from 'react';
import { useAtom } from 'jotai';
import {
  DiscoverSort,
  discoverSortByAddressAtom,
  discoverSortThisVisitAtom,
  isDiscoverSort,
} from '../state/global/discover';
import { useAccountPreference } from './useAccountPreference';

/**
 * The order Discover lists publications in, remembered for each account.
 * Without an account it can still be changed, for this visit only.
 */
export function useDiscoverSort(): [
  DiscoverSort,
  (sort: DiscoverSort) => void,
  boolean,
] {
  const [stored, store, hasAccount] = useAccountPreference(
    discoverSortByAddressAtom,
    'newest',
    isDiscoverSort
  );
  const [thisVisit, setThisVisit] = useAtom(discoverSortThisVisitAtom);

  const setSort = useCallback(
    (sort: DiscoverSort) => {
      if (hasAccount) store(sort);
      else setThisVisit(sort);
    },
    [hasAccount, store, setThisVisit]
  );

  return [hasAccount ? stored : (thisVisit ?? 'newest'), setSort, hasAccount];
}
