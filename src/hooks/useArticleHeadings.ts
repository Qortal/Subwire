import { RefObject, useEffect, useState } from 'react';

// Space kept above a heading scrolled to, so it clears the fixed back and
// search buttons (16 px from the top, 48 px high, then a 16 px gap).
const HEADING_SCROLL_MARGIN = '80px';

export interface ArticleHeading {
  id: string;
  text: string;
  /** 0 for the top heading level used in the article, then 1 and 2. */
  depth: number;
  element: HTMLElement;
}

/**
 * Turns heading text into an id such as 'sec-the-first-part'. The 'sec-'
 * prefix keeps ids from clashing with DOM property names, which HTML
 * sanitizers strip.
 */
export function headingSlug(text: string): string {
  const slug = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
  return `sec-${slug || 'section'}`;
}

/** Gives each H1 to H3 in root a unique id and lists them. */
function scanHeadings(root: HTMLElement): ArticleHeading[] {
  const elements = Array.from(
    root.querySelectorAll<HTMLElement>('h1, h2, h3')
  ).filter((el) => (el.textContent || '').trim());
  if (elements.length === 0) return [];

  const levels = elements.map((el) => Number(el.tagName.charAt(1)));
  const topLevel = Math.min(...levels);
  const used = new Set<string>();

  return elements.map((element, index) => {
    const text = (element.textContent || '').replace(/\s+/g, ' ').trim();
    const base = headingSlug(text);
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    element.id = id;
    element.style.scrollMarginTop = HEADING_SCROLL_MARGIN;
    return {
      id,
      text,
      depth: Math.min(levels[index] - topLevel, 2),
      element,
    };
  });
}

/**
 * Finds the H1 to H3 headings in the rendered article body and gives each a
 * stable, unique id. The ids are added to the DOM after render, so they are
 * the same whatever pipeline produced the HTML, and the table of contents is
 * built from the very elements it scrolls to. React sets innerHTML again
 * whenever the page re-renders, so the body is watched and scanned again
 * each time its nodes are replaced.
 *
 * @param contentRef - The element that holds the rendered article HTML
 * @param html - The rendered HTML string, so the scan runs again when it changes
 */
export function useArticleHeadings(
  contentRef: RefObject<HTMLElement | null>,
  html: string
): ArticleHeading[] {
  const [headings, setHeadings] = useState<ArticleHeading[]>([]);

  useEffect(() => {
    const root = contentRef.current;
    if (!root || !html) {
      setHeadings([]);
      return;
    }

    const rescan = () => setHeadings(scanHeadings(root));
    rescan();

    // Mutation callbacks are batched once per task. Setting ids changes
    // attributes only, so the scan never triggers itself.
    const observer = new MutationObserver(rescan);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [contentRef, html]);

  return headings;
}

/** Scrolls a heading into view, without animation if the reader prefers. */
export function scrollToHeading(heading: ArticleHeading): void {
  const reduceMotion = window.matchMedia?.(
    '(prefers-reduced-motion: reduce)'
  ).matches;
  heading.element.scrollIntoView({
    behavior: reduceMotion ? 'auto' : 'smooth',
    block: 'start',
  });
}
