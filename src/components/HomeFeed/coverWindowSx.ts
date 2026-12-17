// Styles for the cover window cards (see CoverWindow and PublicationCard).

/** How tall the cover is at the top of a card */
export const COVER_WINDOW_HEIGHT = 140;

/** How far the panel rises over the cover, and how far in from the sides */
export const PANEL_OVERLAP = 24;
export const PANEL_INSET = 8;

/**
 * The panel over a card's cover, where its words are: like the content of
 * the publication's page, it rises over the cover with curved top corners
 * and a soft shadow, a little in from the sides and the foot.
 */
export const windowPanelSx = ({
  palette,
}: {
  palette: { mode: 'light' | 'dark'; background: { paper: string } };
}) => ({
  position: 'relative' as const,
  zIndex: 1,
  flex: 1,
  display: 'flex',
  flexDirection: 'column' as const,
  minWidth: 0,
  mt: `-${PANEL_OVERLAP}px`,
  mx: `${PANEL_INSET}px`,
  mb: `${PANEL_INSET}px`,
  // Rounded at the foot too, a little less, as it sits inside the card's corners
  borderRadius: '16px 16px 12px 12px',
  bgcolor: palette.background.paper,
  boxShadow:
    palette.mode === 'light'
      ? '0 -4px 16px rgba(0, 0, 0, 0.08)'
      : '0 -4px 16px rgba(0, 0, 0, 0.4)',
  transition: 'box-shadow 0.3s ease',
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
