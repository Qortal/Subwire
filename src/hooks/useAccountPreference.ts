import { useCallback } from 'react';
import { PrimitiveAtom, useAtom } from 'jotai';
import { useGlobal } from 'qapp-core';

/**
 * Reads and writes one account's value in a `{ address: value }` map kept in
 * localStorage, like the app's other per-account preferences. Without an
 * account the default is used and nothing is saved.
 */
export function useAccountPreference<T>(
  mapAtom: PrimitiveAtom<Record<string, T>>,
  fallback: T,
  isValid: (value: unknown) => value is T
): [T, (value: T) => void, boolean] {
  const { auth } = useGlobal();
  const address = auth?.address;
  const [map, setMap] = useAtom(mapAtom);
  const stored =
    address && map && typeof map === 'object' ? map[address] : undefined;
  const value = isValid(stored) ? stored : fallback;

  const setValue = useCallback(
    (next: T) => {
      if (!address) return;
      setMap((prev) => ({
        ...(prev && typeof prev === 'object' ? prev : {}),
        [address]: next,
      }));
    },
    [address, setMap]
  );

  return [value, setValue, !!address];
}

export const isBoolean = (value: unknown): value is boolean =>
  typeof value === 'boolean';
