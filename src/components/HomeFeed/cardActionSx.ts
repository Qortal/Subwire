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
 * After a card is removed its button is gone, so keyboard focus would fall
 * back to the page. Moves it to the first remaining card in the grid.
 */
export function focusFirstCardIfLost(gridRef: RefObject<HTMLElement | null>) {
  requestAnimationFrame(() => {
    const active = document.activeElement;
    if (active && active !== document.body) return;
    gridRef.current
      ?.querySelector<HTMLElement>('.MuiCardActionArea-root')
      ?.focus();
  });
}
