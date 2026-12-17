import { atom } from 'jotai';

/**
 * True until the Hub account request has finished and, when the account has a
 * remembered name, the switch to that name is done. Pages render while this is
 * true; only the parts that need the account wait for it. Set by Layout.
 */
export const isAccountLoadingAtom = atom<boolean>(true);
