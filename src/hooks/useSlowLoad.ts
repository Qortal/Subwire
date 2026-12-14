import { useCallback, useEffect, useState } from 'react';

/** How long a load may take before we offer a Retry. */
export const SLOW_LOAD_MS = 15000;

/**
 * Returns true once `delayMs` has passed since mount (or since the last
 * restart). Call `restart` after a retry to start the clock again.
 */
export function useSlowLoad(delayMs: number = SLOW_LOAD_MS) {
  const [isSlow, setIsSlow] = useState(false);
  const [round, setRound] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), delayMs);
    return () => clearTimeout(timer);
  }, [delayMs, round]);

  const restart = useCallback(() => {
    setIsSlow(false);
    setRound((r) => r + 1);
  }, []);

  return { isSlow, restart };
}
