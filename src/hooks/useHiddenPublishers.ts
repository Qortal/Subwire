import { useCallback, useMemo } from 'react';
import { useAtom, useSetAtom } from 'jotai';
import { useGlobal } from 'qapp-core';
import {
  hiddenPublisherChangeAtom,
  hiddenPublishersByAddressAtom,
} from '../state/global/hiddenPublishers';

const EMPTY: string[] = [];

const nameKey = (name: string) => name.trim().toLowerCase();

const readList = (
  map: unknown,
  address: string | null | undefined
): string[] => {
  if (!address || !map || typeof map !== 'object') return EMPTY;
  const list = (map as Record<string, unknown>)[address];
  return Array.isArray(list)
    ? list.filter((name): name is string => typeof name === 'string')
    : EMPTY;
};

let changeId = 0;

/**
 * The publishers the signed-in account has hidden, with helpers to hide and
 * unhide them. Hide and unhide also open the Undo snackbar.
 */
export function useHiddenPublishers() {
  const { auth } = useGlobal();
  const address = auth?.address;
  const [map, setMap] = useAtom(hiddenPublishersByAddressAtom);
  const setChange = useSetAtom(hiddenPublisherChangeAtom);

  const hidden = useMemo(() => readList(map, address), [map, address]);
  const hiddenKeys = useMemo(() => new Set(hidden.map(nameKey)), [hidden]);

  const isHidden = useCallback(
    (name: string | null | undefined) =>
      !!name && hiddenKeys.size > 0 && hiddenKeys.has(nameKey(name)),
    [hiddenKeys]
  );

  const setHidden = useCallback(
    (name: string, hide: boolean, { notify = true } = {}) => {
      if (!address || !name.trim()) return;
      const key = nameKey(name);
      setMap((prev) => {
        const list = readList(prev, address).filter((n) => nameKey(n) !== key);
        const next = hide ? [name, ...list] : list;
        const rest = { ...(prev && typeof prev === 'object' ? prev : {}) };
        if (next.length) rest[address] = next;
        else delete rest[address];
        return rest;
      });
      if (notify) setChange({ id: ++changeId, name, hidden: hide });
    },
    [address, setMap, setChange]
  );

  const hide = useCallback(
    (name: string) => setHidden(name, true),
    [setHidden]
  );
  const unhide = useCallback(
    (name: string) => setHidden(name, false),
    [setHidden]
  );

  return {
    /** Newest first */
    hidden,
    isHidden,
    hide,
    unhide,
    setHidden,
    canHide: !!address,
  };
}
