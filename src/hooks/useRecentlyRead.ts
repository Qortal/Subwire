import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import {
  getRecentlyRead,
  recordArticleVisit,
  saveReadingProgress,
} from '../utils/recentlyRead';

const SAVE_DELAY_MS = 400;
const RESUME_DELAY_MS = 300;
// How long the restored position is kept while the page is still growing
const RESUME_WINDOW_MS = 3000;
const RESUME_CHECK_MS = 150;
// Any of these means the reader has taken over the scrolling
const READER_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'];

const getScrollProgress = () => {
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
  if (maxScroll <= 0) return null;
  return window.scrollY / maxScroll;
};

/**
 * Remembers that a publication was opened and how far it was read, for the
 * home page's "Continue reading" section. When the page was opened with
 * `resumeReading` in the router state, scrolls back to the saved position.
 *
 * @param ready true once the article body is on screen
 */
export function useRecentlyRead(
  name: string | undefined,
  identifier: string | undefined,
  title: string | undefined,
  ready: boolean
) {
  const location = useLocation();
  const resumeReading = !!(location.state as { resumeReading?: boolean } | null)
    ?.resumeReading;

  // Record the visit once the article is shown
  useEffect(() => {
    if (!ready || !name || !identifier) return;
    recordArticleVisit(name, identifier, title || '');
  }, [ready, name, identifier, title]);

  // Restore the saved position, then keep track of the reading progress
  useEffect(() => {
    if (!ready || !name || !identifier) return;

    let saveTimer: ReturnType<typeof setTimeout> | undefined;
    // Measured while the article is still on the page, saved a little later
    let lastProgress: number | null = null;

    const save = () => {
      saveTimer = undefined;
      if (lastProgress !== null) {
        saveReadingProgress(name, identifier, lastProgress);
      }
    };

    const handleScroll = () => {
      lastProgress = getScrollProgress();
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(save, SAVE_DELAY_MS);
    };

    const saved = resumeReading
      ? getRecentlyRead(name, identifier)?.progress
      : undefined;
    let stopRestoring = () => {};
    if (saved !== undefined && saved > 0.02 && saved < 0.98) {
      let checkTimer: ReturnType<typeof setInterval> | undefined;
      let windowTimer: ReturnType<typeof setTimeout> | undefined;
      let restoredHeight = 0;

      const restore = () => {
        const height = document.documentElement.scrollHeight;
        const maxScroll = height - window.innerHeight;
        if (maxScroll > 0 && height !== restoredHeight) {
          restoredHeight = height;
          window.scrollTo({ top: saved * maxScroll, behavior: 'instant' });
        }
      };

      // Media players and images can still change the page height after the
      // first jump, so keep the position until the reader scrolls or a few
      // seconds have passed.
      const resumeTimer = setTimeout(() => {
        restore();
        checkTimer = setInterval(restore, RESUME_CHECK_MS);
        windowTimer = setTimeout(stopRestoring, RESUME_WINDOW_MS);
      }, RESUME_DELAY_MS);

      stopRestoring = () => {
        clearTimeout(resumeTimer);
        if (windowTimer) clearTimeout(windowTimer);
        if (checkTimer) clearInterval(checkTimer);
        READER_EVENTS.forEach((event) =>
          window.removeEventListener(event, stopRestoring)
        );
      };
      READER_EVENTS.forEach((event) =>
        window.addEventListener(event, stopRestoring, { passive: true })
      );
    }

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      stopRestoring();
      if (saveTimer) {
        clearTimeout(saveTimer);
        save();
      }
    };
  }, [ready, name, identifier, resumeReading]);
}
