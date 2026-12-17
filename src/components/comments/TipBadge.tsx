import { Chip, Tooltip } from '@mui/material';
import { alpha, darken, useTheme } from '@mui/material/styles';
import { VolunteerActivism } from '@mui/icons-material';
import { formatQort } from '../../utils/tipQdn';

/**
 * ok: the payment checks out. checking: not known yet, so muted and never
 * counted. own: your own, just sent.
 */
export type TipBadgeState = 'ok' | 'checking' | 'own';

/** "5 QORT" with the tip icon, after a comment's time. */
export function TipBadge({
  amount,
  state,
}: {
  amount: number;
  state: TipBadgeState;
}) {
  const theme = useTheme();
  const label = `${formatQort(amount)} QORT`;
  const checking = state === 'checking';
  const { main, dark, light } = theme.palette.primary;
  // A tonal chip: dark text on a light tint, or light text on a dark one, at
  // over 4.5:1 on a plain comment and on a tipped (tinted) one alike.
  const tone =
    theme.palette.mode === 'dark'
      ? { bg: alpha(main, 0.2), fg: light }
      : { bg: alpha(main, 0.16), fg: darken(dark, 0.3) };
  const chip = (
    <Chip
      role="img"
      aria-label={
        checking ? `Tip of ${label}, checking the payment` : `Tipped ${label}`
      }
      icon={<VolunteerActivism />}
      label={label}
      size="small"
      variant={checking ? 'outlined' : 'filled'}
      sx={{
        height: 20,
        fontSize: '0.7rem',
        fontWeight: 600,
        ...(checking
          ? { color: 'text.secondary' }
          : { bgcolor: tone.bg, color: tone.fg }),
        '& .MuiChip-icon': {
          fontSize: 13,
          ml: 0.75,
          mr: -0.25,
          color: checking ? 'inherit' : tone.fg,
        },
      }}
    />
  );
  return (
    <Tooltip
      title={
        checking
          ? 'Checking the payment…'
          : state === 'own'
            ? `Your tip of ${label}`
            : `Tipped ${label} to the author`
      }
    >
      {chip}
    </Tooltip>
  );
}
