/**
 * Local list of recently opened publications, used by the home page's
 * "Continue reading" section. Stored in localStorage on this device only.
 * Only the author name, identifier, public title, time and scroll progress
 * are kept: never any article content.
 */

export const RECENTLY_READ_STORAGE_KEY = 'subwire_recently_read';
export const MAX_RECENTLY_READ = 20;
const MAX_TITLE_LENGTH = 200;

export interface RecentlyReadEntry {
  name: string;
  identifier: string;
  title: string;
  ts: number;
  /** How far down the page the reader got, from 0 to 1 */
  progress?: number;
}

const isEntry = (value: unknown): value is RecentlyReadEntry => {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.name === 'string' &&
    typeof entry.identifier === 'string' &&
    typeof entry.ts === 'number'
  );
};

const clampProgress = (progress: number) =>
  Math.min(1, Math.max(0, Math.round(progress * 1000) / 1000));

export function loadRecentlyRead(): RecentlyReadEntry[] {
  try {
    const raw = localStorage.getItem(RECENTLY_READ_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isEntry)
      .map((entry) => ({
        name: entry.name,
        identifier: entry.identifier,
        title: typeof entry.title === 'string' ? entry.title : '',
        ts: entry.ts,
        ...(typeof entry.progress === 'number'
          ? { progress: clampProgress(entry.progress) }
          : {}),
      }))
      .sort((a, b) => b.ts - a.ts);
  } catch {
    return [];
  }
}

function storeRecentlyRead(entries: RecentlyReadEntry[]) {
  try {
    localStorage.setItem(
      RECENTLY_READ_STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_RECENTLY_READ))
    );
  } catch (error) {
    console.error('Error saving recently read list:', error);
  }
}

const isSame = (entry: RecentlyReadEntry, name: string, identifier: string) =>
  entry.name === name && entry.identifier === identifier;

export function getRecentlyRead(
  name: string,
  identifier: string
): RecentlyReadEntry | undefined {
  return loadRecentlyRead().find((entry) => isSame(entry, name, identifier));
}

/** Moves a publication to the top of the list, keeping its saved progress */
export function recordArticleVisit(
  name: string,
  identifier: string,
  title: string
) {
  const entries = loadRecentlyRead();
  const existing = entries.find((entry) => isSame(entry, name, identifier));
  const updated: RecentlyReadEntry = {
    name,
    identifier,
    title: (title || existing?.title || '').slice(0, MAX_TITLE_LENGTH),
    ts: Date.now(),
    ...(existing?.progress !== undefined
      ? { progress: existing.progress }
      : {}),
  };
  storeRecentlyRead([
    updated,
    ...entries.filter((entry) => !isSame(entry, name, identifier)),
  ]);
}

export function saveReadingProgress(
  name: string,
  identifier: string,
  progress: number
) {
  const entries = loadRecentlyRead();
  const index = entries.findIndex((entry) => isSame(entry, name, identifier));
  if (index === -1) return;
  const next = clampProgress(progress);
  if (entries[index].progress === next) return;
  entries[index] = { ...entries[index], progress: next };
  storeRecentlyRead(entries);
}

export function removeRecentlyRead(name: string, identifier: string) {
  storeRecentlyRead(
    loadRecentlyRead().filter((entry) => !isSame(entry, name, identifier))
  );
}

export function clearRecentlyRead() {
  try {
    localStorage.removeItem(RECENTLY_READ_STORAGE_KEY);
  } catch (error) {
    console.error('Error clearing recently read list:', error);
  }
}

/**
 * Puts back entries that were removed (for Undo). Entries saved in the
 * meantime win, so newer reading progress is never lost.
 */
export function restoreRecentlyRead(entries: RecentlyReadEntry[]) {
  const current = loadRecentlyRead();
  const restored = entries.filter(
    (entry) =>
      !current.some((other) => isSame(other, entry.name, entry.identifier))
  );
  storeRecentlyRead([...current, ...restored].sort((a, b) => b.ts - a.ts));
}
