import { atomWithStorage } from 'jotai/utils';

/** Discover's tabs, in order. The index is what gets stored. */
export const DISCOVER_TABS = ['All', 'Only public', 'Your Subscriptions'];

// Remembers the tab last chosen on Discover; Settings changes it too
export const discoverSelectedTabAtom = atomWithStorage<number>(
  'discover_page_selected_tab',
  0 // Default to "All" tab
);
