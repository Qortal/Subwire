import { RefObject, useEffect, useState } from 'react';
import { Box } from '@mui/material';
import { useReadingProgressSetting } from '../../hooks/useReadingProgressSetting';

interface ReadingProgressProps {
  /** The article body. Progress reaches 100% when its end is in view. */
  targetRef: RefObject<HTMLElement | null>;
}

function measureProgress(target: HTMLElement | null): number {
  const scrollY = window.scrollY;
  const end = target
    ? target.getBoundingClientRect().bottom + scrollY - window.innerHeight
    : document.documentElement.scrollHeight - window.innerHeight;
  if (end <= 0) return 1;
  return Math.min(1, Math.max(0, scrollY / end));
}

/** A thin bar across the top of the window that fills as the reader scrolls. */
export const ReadingProgress = ({ targetRef }: ReadingProgressProps) => {
  const [progress, setProgress] = useState(0);
  // Turned off in Settings: no bar and no scroll listener
  const [enabled] = useReadingProgressSetting();

  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      // Rounded so tiny scrolls don't re-render
      setProgress(Math.round(measureProgress(targetRef.current) * 1000) / 1000);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    schedule();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [targetRef, enabled]);

  if (!enabled) return null;

  const percent = Math.round(progress * 100);

  return (
    <Box
      role="progressbar"
      aria-label="Reading progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      data-reader-no-print
      style={{ opacity: progress > 0 ? 1 : 0 }}
      sx={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        height: 3,
        zIndex: 1250,
        pointerEvents: 'none',
        transition: 'opacity 0.2s ease',
      }}
    >
      {/* Inline style, not sx, so scrolling doesn't create a class per value */}
      <Box
        style={{ transform: `scaleX(${progress})` }}
        sx={{
          height: '100%',
          transformOrigin: 'left center',
          background: (theme) =>
            theme.palette.mode === 'light'
              ? 'linear-gradient(90deg, #667eea 0%, #764ba2 100%)'
              : 'linear-gradient(90deg, #7b8cff 0%, #a77bdb 100%)',
        }}
      />
    </Box>
  );
};
