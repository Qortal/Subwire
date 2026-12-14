import { Chip, Tooltip } from '@mui/material';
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
  const label = `${formatQort(amount)} QORT`;
  const checking = state === 'checking';
  const chip = (
    <Chip
      role="img"
      aria-label={
        checking ? `Tip of ${label}, checking the payment` : `Tipped ${label}`
      }
      icon={<VolunteerActivism />}
      label={label}
      size="small"
      color={checking ? 'default' : 'primary'}
      variant={checking ? 'outlined' : 'filled'}
      sx={{
        height: 20,
        fontSize: '0.7rem',
        fontWeight: 600,
        ...(checking ? { color: 'text.secondary' } : {}),
        '& .MuiChip-icon': { fontSize: 13, ml: 0.75, mr: -0.25 },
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
