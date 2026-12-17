import { atom, getDefaultStore } from 'jotai';
import { atomWithStorage } from 'jotai/utils';

export const MAX_RECENT_SEARCHES = 8;

// Prefixed key: every Q-App on the node shares this origin's localStorage.
// Not per address: searches aren't account data.
export const recentSearchesAtom = atomWithStorage<string[]>(
  'subwire_recent_searches',
  []
);

/** Adds a search to the front of the list: deduped, at most 8 kept. */
export function pushRecentSearch(list: unknown, q: string): string[] {
  const prev = Array.isArray(list)
    ? list.filter((x): x is string => typeof x === 'string')
    : [];
  const text = (q || '').trim().slice(0, 100);
  if (text.length < 2) return prev;
  const lower = text.toLowerCase();
  return [text, ...prev.filter((x) => x.toLowerCase() !== lower)].slice(
    0,
    MAX_RECENT_SEARCHES
  );
}

export const searchDialogOpenAtom = atom(false);

/** Opens the search dialog from anywhere (no hook needed). */
export function openSearchDialog() {
  getDefaultStore().set(searchDialogOpenAtom, true);
}
