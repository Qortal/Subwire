// Saves the article being written as a local draft while the writer works:
// a short pause after each change, when the page is hidden, and when the
// page closes. Also keeps the writer from leaving with unsaved changes.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useBlocker, type Blocker } from 'react-router-dom';

export type DraftSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

interface DraftAutosaveOptions {
  /** False until there is somewhere to save (a name and a draft id). */
  enabled: boolean;
  /** Changes whenever anything worth saving changes. */
  changeKey: string;
  /** Nothing to save yet (an untouched new article). */
  isEmpty: boolean;
  /** Writes the draft; reads the page's current values when called. */
  save: () => Promise<void>;
  /**
   * The state right now, including typing the editor has not handed over
   * yet. Used when leaving, where waiting for the next render is too late.
   */
  snapshot?: () => { changeKey: string; isEmpty: boolean };
  delay?: number;
}

export interface DraftAutosave {
  status: DraftSaveStatus;
  savedAt: number | null;
  /** "Saving…", "Saved 12:04" or "Save failed". */
  statusText: string;
  /** Saves now if anything changed (or always, with force). */
  saveNow: (force?: boolean) => Promise<boolean>;
  /** The given state is what is already stored (a loaded article or draft). */
  setBaseline: (key: string) => void;
  /** No more saving, e.g. once the article is published. */
  stop: () => void;
  blocker: Blocker;
}

/** Everything a draft holds, as one comparable string. */
export const draftChangeKey = (
  body: string,
  title: string,
  subtitle: string,
  cover: File | null
) =>
  [body, title, subtitle, cover ? `${cover.name}:${cover.size}` : ''].join(
    '\u0000'
  );

const timeOf = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export function useDraftAutosave({
  enabled,
  changeKey,
  isEmpty,
  save,
  snapshot,
  delay = 2000,
}: DraftAutosaveOptions): DraftAutosave {
  const [status, setStatus] = useState<DraftSaveStatus>('idle');
  const [savedAt, setSavedAt] = useState<number | null>(null);

  const saveRef = useRef(save);
  saveRef.current = save;
  const keyRef = useRef(changeKey);
  keyRef.current = changeKey;
  const emptyRef = useRef(isEmpty);
  emptyRef.current = isEmpty;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const current = useCallback(
    () =>
      snapshotRef.current?.() ?? {
        changeKey: keyRef.current,
        isEmpty: emptyRef.current,
      },
    []
  );

  const savedKeyRef = useRef<string | null>(null);
  const stoppedRef = useRef(false);
  const runningRef = useRef<Promise<boolean> | null>(null);

  const isDirty = useCallback(() => {
    if (!enabledRef.current || stoppedRef.current) return false;
    const now = current();
    return !now.isEmpty && now.changeKey !== savedKeyRef.current;
  }, [current]);

  const saveNow = useCallback(
    async (force = false): Promise<boolean> => {
      if (stoppedRef.current || !enabledRef.current) return false;
      if (runningRef.current) await runningRef.current;
      const { changeKey: key, isEmpty: empty } = current();
      if (!force && (empty || key === savedKeyRef.current)) {
        return true;
      }
      const run = (async () => {
        setStatus('saving');
        try {
          await saveRef.current();
          savedKeyRef.current = key;
          setSavedAt(Date.now());
          setStatus('saved');
          return true;
        } catch (error) {
          console.error('Error saving draft:', error);
          setStatus('error');
          return false;
        }
      })();
      runningRef.current = run;
      try {
        return await run;
      } finally {
        if (runningRef.current === run) runningRef.current = null;
      }
    },
    [current]
  );

  // A pause after the last change.
  useEffect(() => {
    if (!enabled || isEmpty || stoppedRef.current) return;
    if (changeKey === savedKeyRef.current) return;
    const timer = window.setTimeout(() => void saveNow(), delay);
    return () => window.clearTimeout(timer);
  }, [enabled, isEmpty, changeKey, delay, saveNow]);

  // When the page is hidden (tab switch, app in background) or closed.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden' && isDirty()) void saveNow();
    };
    // Saves without asking: in Hub (Electron) a cancelled unload silently
    // keeps the window from closing or the app from reloading.
    const onBeforeUnload = () => {
      if (isDirty()) void saveNow();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [isDirty, saveNow]);

  // On leaving the page; after the editor has handed over its last change.
  useEffect(
    () => () => {
      window.setTimeout(() => {
        if (isDirty()) void saveNow();
      }, 0);
    },
    [isDirty, saveNow]
  );

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      currentLocation.pathname !== nextLocation.pathname && isDirty()
  );

  const setBaseline = useCallback((key: string) => {
    savedKeyRef.current = key;
  }, []);

  const stop = useCallback(() => {
    stoppedRef.current = true;
  }, []);

  const statusText =
    status === 'saving'
      ? 'Saving…'
      : status === 'error'
        ? 'Save failed'
        : status === 'saved' && savedAt
          ? `Saved ${timeOf(savedAt)}`
          : '';

  return {
    status,
    savedAt,
    statusText,
    saveNow,
    setBaseline,
    stop,
    blocker,
  };
}
