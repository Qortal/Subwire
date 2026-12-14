// The size and row layout of the publication cards (Trending, Continue
// reading and the drafts).

/**
 * Every card is at least as tall as one with its cover, a two-line title, a
 * line of subtitle and counts, and so are the placeholders, so nothing below
 * moves when the cards arrive.
 */
export const CARD_HEIGHT = 280;

/**
 * A short row of cards: a grid from small screens up; below that one row
 * that scrolls sideways, with the next card peeking in, so the section stays
 * short.
 */
export const cardRowSx = {
  listStyle: 'none',
  m: 0,
  p: 0,
  display: 'grid',
  gap: 2,
  gridTemplateColumns: { sm: 'repeat(auto-fill, minmax(240px, 1fr))' },
  gridAutoFlow: { xs: 'column', sm: 'row' },
  gridAutoColumns: { xs: 'min(78%, 300px)', sm: 'auto' },
  overflowX: { xs: 'auto', sm: 'visible' },
  scrollSnapType: { xs: 'x mandatory', sm: 'none' },
  scrollPaddingInline: 16,
  // Room for the cards' hover lift and focus ring inside the scroller
  py: { xs: 0.5, sm: 0 },
  my: { xs: -0.5, sm: 0 },
  px: { xs: 2, sm: 0 },
  mx: { xs: -2, sm: 0 },
  '& > li': { scrollSnapAlign: 'start', minWidth: 0 },
  // Touch screens swipe the row, so its scrollbar is only clutter there
  '@media (hover: none)': {
    scrollbarWidth: 'none',
    '&::-webkit-scrollbar': { display: 'none' },
  },
} as const;
