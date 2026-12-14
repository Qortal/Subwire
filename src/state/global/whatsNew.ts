import { atomWithStorage } from 'jotai/utils';

/** Changes with each release that has new What's New lines. */
export const WHATS_NEW_RELEASE = '2026-12';

// The release whose What's New the user has opened, on this device
export const whatsNewSeenAtom = atomWithStorage<string>(
  'subwire_whats_new_seen',
  '',
  undefined,
  { getOnInit: true }
);
