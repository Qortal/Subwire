import type { RefObject } from 'react';

/** Keeps card content at the top when cards in a row differ in height */
export const cardActionSx = {
  height: '100%',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'stretch',
  justifyContent: 'flex-start',
} as const;

/** Places a control (remove, delete) in the top right corner of a HomeCard */
export const cardCornerActionSx = {
  position: 'absolute',
  top: 8,
  right: 8,
  zIndex: 2,
} as const;

/**
 * A control in a card's top right corner, such as Remove or the publisher's
 * menu. Where the device can hover, it shows while the card is hovered or
 * focused, so the cards stay calm.
 */
export const cardCornerRevealSx = {
  position: 'absolute',
  top: 8,
  right: 8,
  zIndex: 3,
  '@media (hover: hover)': {
    opacity: 0,
    transition: 'opacity 0.15s ease',
    '*:hover > &, *:focus-within > &, &:has([aria-expanded="true"]), &:focus-visible':
      { opacity: 1 },
  },
} as const;

/** Quiet text button for section tools such as Clear */
export const sectionToolSx = {
  textTransform: 'none',
  fontWeight: 600,
  color: 'text.secondary',
  px: 1,
  // Lines the label up with the heading when the actions wrap below it
  ml: { xs: -1, sm: 0 },
  '&:hover': { color: 'text.primary' },
} as const;

/**
 * Moves keyboard focus to the nearest section heading of the home page,
 * looking first at the sections after `slot`, then at those before it.
 * For when a whole section has gone and took the focused control with it.
 */
export function focusNearestSectionHeading(slot: HTMLElement | null) {
  for (const step of [
    'nextElementSibling',
    'previousElementSibling',
  ] as const) {
    let sibling = slot?.[step] ?? null;
    while (sibling) {
      const heading = sibling.querySelector<HTMLElement>('h2[tabindex="-1"]');
      if (heading) {
        heading.focus();
        return;
      }
      sibling = sibling[step];
    }
  }
}

/** True when focus has fallen back to the page or sits inside `within` */
const isFocusLost = (within?: HTMLElement | null) => {
  const active = document.activeElement;
  return (
    !active ||
    active === document.body ||
    !active.isConnected ||
    !!within?.contains(active)
  );
};

/**
 * After a card is removed its button is gone, so keyboard focus would fall
 * back to the page. Moves it to the first remaining card in the grid, or,
 * when the section has no cards left, to the next section's heading.
 * Focus inside `from` (a snackbar or dialog that is closing) counts as lost.
 */
export function focusFirstCardIfLost(
  gridRef: RefObject<HTMLElement | null>,
  slotRef: RefObject<HTMLElement | null>,
  from?: HTMLElement | null
) {
  requestAnimationFrame(() => {
    if (!isFocusLost(from)) return;
    const card = gridRef.current?.querySelector<HTMLElement>(
      '.MuiCardActionArea-root'
    );
    if (card) card.focus();
    else focusNearestSectionHeading(slotRef.current);
  });
}
