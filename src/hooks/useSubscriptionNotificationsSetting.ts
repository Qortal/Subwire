import { useCallback, useState } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { useGlobal } from 'qapp-core';
import {
  hubSupportsNotificationPermissionAtom,
  notificationPermissionAtom,
  notificationPermissionDeclinedByAddressAtom,
} from '../state/global/system';
import {
  applyHubNotificationPermissionOutcome,
  requestHubNotificationPermissionOutcome,
} from '../utils/hubNotificationPermissionRequest';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

/**
 * Hub alerts for new subscription posts, as a switch. On asks Hub for
 * permission (as the header button does); off removes SubWire's alerts and
 * remembers the choice for this account, so the app doesn't ask again.
 */
export function useSubscriptionNotificationsSetting() {
  const { auth } = useGlobal();
  const address = auth?.address;
  const supported = useAtomValue(hubSupportsNotificationPermissionAtom);
  const enabled = useAtomValue(notificationPermissionAtom);
  const setEnabled = useSetAtom(notificationPermissionAtom);
  const setDeclinedByAddress = useSetAtom(
    notificationPermissionDeclinedByAddressAtom
  );
  const [isBusy, setIsBusy] = useState(false);

  const setOn = useCallback(
    async (on: boolean) => {
      if (!address || isBusy) return;
      setIsBusy(true);
      try {
        if (on) {
          const outcome = await requestHubNotificationPermissionOutcome();
          applyHubNotificationPermissionOutcome(
            address,
            outcome,
            setDeclinedByAddress,
            setEnabled
          );
        } else {
          setDeclinedByAddress((prev) =>
            prev[address] ? prev : { ...prev, [address]: true }
          );
          setEnabled(false);
          await qortalRequest({ action: 'NOTIFICATION_REMOVE' }).catch(
            (error) => console.error('Failed to remove notifications:', error)
          );
        }
      } finally {
        setIsBusy(false);
      }
    },
    [address, isBusy, setDeclinedByAddress, setEnabled]
  );

  return {
    /** null while Hub hasn't said yet */
    supported,
    enabled,
    isBusy,
    setOn,
    hasAccount: !!address,
  };
}
