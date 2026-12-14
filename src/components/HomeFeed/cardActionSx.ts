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
