// Saves the article being written as a local draft while the writer works:
// a short pause after each change, when the page is hidden, and when the
// page closes. The save state lives in a small store, so only the status
// button re-renders when it changes, never the page.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react';
import { useBlocker, type Blocker } from 'react-router-dom';

export interface DraftSaveState {
  saving: boolean;
  /** The last save failed (cleared by the next one that works). */
  failed: boolean;
  /** When the draft was last saved, or loaded as saved. */
  savedAt: number | null;
  /** Typing the editor has not handed over yet. */
  editing: boolean;
  /** The page holds changes the stored draft does not have. */
  changed: boolean;
}

export type DraftSaveView = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

export const draftSaveView = (s: DraftSaveState): DraftSaveView =>
  s.saving
    ? 'saving'
    : s.failed
      ? 'error'
      : s.editing || s.changed
        ? 'pending'
        : s.savedAt
          ? 'saved'
          : 'idle';

export interface DraftSaveStore {
  get: () => DraftSaveState;
  subscribe: (listener: () => void) => () => void;
}

function createStore(): DraftSaveStore & {
  set: (patch: Partial<DraftSaveState>) => void;
} {
  let state: DraftSaveState = {
    saving: false,
    failed: false,
    savedAt: null,
    editing: false,
    changed: false,
  };
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set: (patch) => {
      const next = { ...state, ...patch };
      if (
        (Object.keys(patch) as (keyof DraftSaveState)[]).every(
          (k) => next[k] === state[k]
        )
      ) {
        return;
      }
      state = next;
      listeners.forEach((l) => l());
    },
  };
}

/** The save state, for the components that show it. */
export const useDraftSaveState = (store: DraftSaveStore) =>
  useSyncExternalStore(store.subscribe, store.get);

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
   * yet. Used when saving, where waiting for the next render is too late.
   */
  snapshot?: () => { changeKey: string; isEmpty: boolean };
  delay?: number;
}

export interface DraftAutosave {
  store: DraftSaveStore;
  /** Saves now if anything changed (or always, with force). */
  saveNow: (force?: boolean) => Promise<boolean>;
  /** The given state is what is already stored (a loaded article or draft). */
  setBaseline: (key: string, savedAt?: number) => void;
  /** The editor has started a change it will hand over shortly. */
  markEditing: () => void;
  /** The editor has handed its change over (it may be no change at all). */
  markEditorSettled: () => void;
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

export function useDraftAutosave({
  enabled,
  changeKey,
  isEmpty,
  save,
  snapshot,
  delay = 2000,
}: DraftAutosaveOptions): DraftAutosave {
  const store = useMemo(() => createStore(), []);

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
        store.set({ saving: true });
        try {
          await saveRef.current();
          savedKeyRef.current = key;
          store.set({
            saving: false,
            failed: false,
            savedAt: Date.now(),
            // Typing during the save is still to be saved.
            changed: keyRef.current !== key,
          });
          return true;
        } catch (error) {
          console.error('Error saving draft:', error);
          store.set({ saving: false, failed: true });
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
    [current, store]
  );

  // Before paint, so the status never shows "saved" for a frame while a
  // change is on its way.
  useLayoutEffect(() => {
    store.set({
      changed:
        enabled &&
        !stoppedRef.current &&
        !isEmpty &&
        changeKey !== savedKeyRef.current,
    });
  }, [enabled, isEmpty, changeKey, store]);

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

  // In-app navigation waits for the save (see UnsavedChangesDialog).
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      currentLocation.pathname !== nextLocation.pathname && isDirty()
  );

  const setBaseline = useCallback(
    (key: string, savedAt?: number) => {
      savedKeyRef.current = key;
      store.set({
        changed: false,
        ...(savedAt ? { savedAt, failed: false } : {}),
      });
    },
    [store]
  );

  const markEditing = useCallback(() => {
    if (enabledRef.current && !stoppedRef.current) {
      store.set({ editing: true });
    }
  }, [store]);

  const markEditorSettled = useCallback(
    () => store.set({ editing: false }),
    [store]
  );

  const stop = useCallback(() => {
    stoppedRef.current = true;
    store.set({ editing: false, changed: false });
  }, [store]);

  return useMemo(
    () => ({
      store,
      saveNow,
      setBaseline,
      markEditing,
      markEditorSettled,
      stop,
      blocker,
    }),
    [store, saveNow, setBaseline, markEditing, markEditorSettled, stop, blocker]
  );
}
