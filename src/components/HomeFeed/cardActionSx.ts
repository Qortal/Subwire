/** Keeps card content at the top when cards in a row differ in height */
export const cardActionSx = {
  height: '100%',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'stretch',
  justifyContent: 'flex-start',
} as const;
