import { atom } from 'jotai';
import { atomWithStorage } from 'jotai/utils';

/**
 * Publishers each account has hidden from its feeds: `{ address: names[] }`.
 * Hiding isn't blocking: their pages and links still open. Names keep the
 * spelling they were hidden with and are compared case-insensitively.
 */
export const hiddenPublishersByAddressAtom = atomWithStorage<
  Record<string, string[]>
>('subwire_hidden_publishers_by_address', {}, undefined, { getOnInit: true });

export interface HiddenPublisherChange {
  /** New for every change, so the snackbar starts over */
  id: number;
  name: string;
  hidden: boolean;
}

/** The last hide or unhide, for the Undo snackbar. */
export const hiddenPublisherChangeAtom = atom<HiddenPublisherChange | null>(
  null
);
