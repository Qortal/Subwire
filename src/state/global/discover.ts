import { atom } from 'jotai';
import { atomWithStorage } from 'jotai/utils';

/** Discover's tabs, in order. The index is what gets stored. */
export const DISCOVER_TABS = ['All', 'Only public', 'Your Subscriptions'];

/** How a link names each tab (`/discover?tab=public`), in the same order. */
const DISCOVER_TAB_PARAMS = ['all', 'public', 'subscriptions'];

/** The tab a link names, or null. */
export const linkedDiscoverTab = (param: string | null) => {
  const index = param ? DISCOVER_TAB_PARAMS.indexOf(param) : -1;
  return index >= 0 ? index : null;
};

// Remembers the tab last chosen on Discover; Settings changes it too
export const discoverSelectedTabAtom = atomWithStorage<number>(
  'discover_page_selected_tab',
  0 // Default to "All" tab
);

/**
 * Discover's orders. Newest pages through every publication; the others
 * rank the newest ones by readers' likes and comments.
 */
export const DISCOVER_SORTS = [
  { value: 'newest', label: 'Newest' },
  { value: 'trending', label: 'Trending' },
  { value: 'liked', label: 'Most liked' },
  { value: 'commented', label: 'Most commented' },
] as const;

export type DiscoverSort = (typeof DISCOVER_SORTS)[number]['value'];

export const isDiscoverSort = (value: unknown): value is DiscoverSort =>
  DISCOVER_SORTS.some((sort) => sort.value === value);

// The order each account last chose on Discover; Settings changes it too
export const discoverSortByAddressAtom = atomWithStorage<
  Record<string, DiscoverSort>
>('subwire_discover_sort_by_address', {}, undefined, { getOnInit: true });

// Without an account the order is kept for this visit only
export const discoverSortThisVisitAtom = atom<DiscoverSort | null>(null);
