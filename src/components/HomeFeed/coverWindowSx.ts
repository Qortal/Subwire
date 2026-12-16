// Styles for the cover window cards (see CoverWindow and PublicationCard).

/** How tall the cover is at the top of a card */
export const COVER_WINDOW_HEIGHT = 116;

/** The grey panel under a card's cover, where its words are */
export const windowPanelSx = ({
  palette,
}: {
  palette: { mode: 'light' | 'dark' };
}) => ({
  flex: 1,
  display: 'flex',
  flexDirection: 'column' as const,
  minWidth: 0,
  bgcolor:
    palette.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.06)'
      : 'rgba(0, 0, 0, 0.035)',
});

/** A round control on a card's cover (remove, delete), clear on any picture */
export const coverControlSx = {
  color: '#fff',
  bgcolor: 'rgba(0, 0, 0, 0.45)',
  backdropFilter: 'blur(4px)',
  '&:hover': { bgcolor: 'rgba(0, 0, 0, 0.65)' },
} as const;

/** A small label on a card's cover, such as the kind or the rank */
export const coverTagSx = {
  display: 'inline-flex',
  alignItems: 'center',
  height: 22,
  px: 1,
  borderRadius: 11,
  fontSize: 12,
  fontWeight: 700,
  lineHeight: 1,
  color: '#fff',
  bgcolor: 'rgba(0, 0, 0, 0.5)',
  backdropFilter: 'blur(4px)',
} as const;
