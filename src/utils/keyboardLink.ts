import type { KeyboardEvent } from 'react';

/**
 * Props that make a clickable, non-link element (a card, an author row)
 * reachable with Tab and openable with Enter, like a real link.
 * Keys pressed on nested controls are ignored, so they keep their own action.
 */
export function keyboardLinkProps(onOpen: () => void) {
  return {
    role: 'link' as const,
    tabIndex: 0,
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (event.target !== event.currentTarget || event.key !== 'Enter') {
        return;
      }
      event.preventDefault();
      onOpen();
    },
  };
}
