import { useEffect } from 'react';
import { useSetAtom } from 'jotai';
import { searchDialogOpenAtom } from '../state/global/search';

/**
 * Focuses a search field the reader can see. Returns false if there is none,
 * including when the page's own field is scrolled away: focusing it would
 * pull the page back up to it, so the search dialog opens instead.
 */
export function focusVisibleSearchInput(): boolean {
  const fields = document.querySelectorAll<HTMLElement>(
    '[data-subwire-search-input]'
  );
  // The sticky header covers the top of the page
  const headerBottom =
    document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
  for (const field of fields) {
    if (field.offsetParent === null) continue;
    const { top, bottom } = field.getBoundingClientRect();
    const isInView =
      field.closest('header') !== null ||
      (bottom > headerBottom && top < window.innerHeight);
    if (!isInView) continue;
    field.focus();
    return true;
  }
  return false;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/**
 * "/" or Ctrl/Cmd+K: focus the search field on the page, or open the search
 * dialog where there is none (article and profile pages, small screens).
 */
export function useSearchShortcut() {
  const setOpen = useSetAtom(searchDialogOpenAtom);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isTypingTarget(event.target)) return;
      const slash =
        event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey;
      const commandK =
        (event.key === 'k' || event.key === 'K') &&
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey;
      if (!slash && !commandK) return;
      event.preventDefault();
      if (!focusVisibleSearchInput()) setOpen(true);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setOpen]);
}
