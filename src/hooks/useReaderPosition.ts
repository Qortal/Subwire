import { RefObject, useEffect, useState } from 'react';
import { ArticleHeading } from './useArticleHeadings';

// A heading counts as the current one once it is this close to the top.
const ACTIVE_OFFSET = 120;

interface ReaderPosition {
  /** Index of the heading the reader is in, or -1 above the first one. */
  activeIndex: number;
  /** True while the article body fills the window. */
  inContent: boolean;
}

/** Tracks which heading the reader is in, throttled to animation frames. */
export function useReaderPosition(
  headings: ArticleHeading[],
  contentRef: RefObject<HTMLElement | null>
): ReaderPosition {
  const [position, setPosition] = useState<ReaderPosition>({
    activeIndex: -1,
    inContent: false,
  });

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      let activeIndex = -1;
      for (let i = 0; i < headings.length; i++) {
        if (headings[i].element.getBoundingClientRect().top > ACTIVE_OFFSET) {
          break;
        }
        activeIndex = i;
      }
      const rect = contentRef.current?.getBoundingClientRect();
      const inContent = !!rect && rect.top < 100 && rect.bottom > 200;
      setPosition((prev) =>
        prev.activeIndex === activeIndex && prev.inContent === inContent
          ? prev
          : { activeIndex, inContent }
      );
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
  }, [headings, contentRef]);

  return position;
}
