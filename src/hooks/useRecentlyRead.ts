import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import {
  getRecentlyRead,
  recordArticleVisit,
  saveReadingProgress,
} from '../utils/recentlyRead';

const SAVE_DELAY_MS = 400;
const RESUME_DELAY_MS = 300;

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
    const resumeTimer =
      saved !== undefined && saved > 0.02 && saved < 0.98
        ? setTimeout(() => {
            const maxScroll =
              document.documentElement.scrollHeight - window.innerHeight;
            if (maxScroll > 0) {
              window.scrollTo({
                top: saved * maxScroll,
                behavior: 'instant',
              });
            }
          }, RESUME_DELAY_MS)
        : undefined;

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (resumeTimer) clearTimeout(resumeTimer);
      if (saveTimer) {
        clearTimeout(saveTimer);
        save();
      }
    };
  }, [ready, name, identifier, resumeReading]);
}
