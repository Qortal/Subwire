import { useEffect, useRef, useState } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { useGlobal } from 'qapp-core';
import { isAccountLoadingAtom } from '../state/global/account';
import { preferredNamesMapAtom } from '../state/global/profile';

// If the account request never visibly starts (no loading state, no address,
// no error), stop waiting after this long so the account parts don't hang.
const STARTUP_GRACE_MS = 2000;

/**
 * Whether the account (address and the name to use) is still being worked out.
 * Use it to hold back account-dependent UI such as likes or the Write button.
 */
export const useIsAccountLoading = () => useAtomValue(isAccountLoadingAtom);

/**
 * Keeps isAccountLoadingAtom up to date. Run once, in the app's root Layout,
 * next to useInitializePreferredName.
 */
export const useTrackAccountStatus = () => {
  const { auth } = useGlobal();
  const preferredNamesMap = useAtomValue(preferredNamesMapAtom);
  const setIsAccountLoading = useSetAtom(isAccountLoadingAtom);

  const [startupGraceOver, setStartupGraceOver] = useState(false);
  const sawAuthLoadingRef = useRef(false);
  // useInitializePreferredName checks the remembered name once, for the
  // first address it sees, so only that address waits for the switch.
  const nameCheckAddressRef = useRef<string | null>(null);
  const nameCheckDoneRef = useRef(false);

  const isLoadingUser = !!auth?.isLoadingUser;
  const address = auth?.address || null;
  const name = auth?.name || null;
  const authError = auth?.errorMessageLoadingUser || null;
  const preferredName = address ? preferredNamesMap[address] : undefined;

  useEffect(() => {
    const timer = setTimeout(() => setStartupGraceOver(true), STARTUP_GRACE_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (isLoadingUser) {
      sawAuthLoadingRef.current = true;
      setIsAccountLoading(true);
      return;
    }

    const authSettled =
      sawAuthLoadingRef.current || !!address || !!authError || startupGraceOver;
    if (!authSettled) {
      setIsAccountLoading(true);
      return;
    }

    if (address && !nameCheckDoneRef.current) {
      if (nameCheckAddressRef.current === null) {
        nameCheckAddressRef.current = address;
      }
      const waitingForNameSwitch =
        nameCheckAddressRef.current === address &&
        !!preferredName &&
        name !== preferredName;
      if (waitingForNameSwitch) {
        setIsAccountLoading(true);
        return;
      }
      nameCheckDoneRef.current = true;
    }

    setIsAccountLoading(false);
  }, [
    isLoadingUser,
    address,
    name,
    authError,
    preferredName,
    startupGraceOver,
    setIsAccountLoading,
  ]);
};
