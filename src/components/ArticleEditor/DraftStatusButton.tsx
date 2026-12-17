import { Box, Button, Tooltip, type SxProps, type Theme } from '@mui/material';
import { alpha, keyframes } from '@mui/material/styles';
import {
  draftSaveView,
  useDraftSaveState,
  type DraftSaveStore,
  type DraftSaveView,
} from './useDraftAutosave';

const pulse = keyframes`
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
`;

// Read by screen readers only.
const visuallyHidden = {
  position: 'absolute',
  width: '1px',
  height: '1px',
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
} as const;

const LABEL: Record<DraftSaveView, string> = {
  idle: 'Save draft',
  pending: 'Unsaved',
  saving: 'Saving…',
  saved: 'Draft saved',
  error: 'Save failed',
};

const DOT: Record<DraftSaveView, string> = {
  idle: 'text.disabled',
  pending: 'warning.main',
  saving: 'warning.main',
  saved: 'success.main',
  error: 'error.main',
};

const timeOf = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

const isMac =
  typeof navigator !== 'undefined' &&
  /Mac|iP(hone|ad)/.test(navigator.platform);
const SHORTCUT = isMac ? '⌘S' : 'Ctrl+S';

/**
 * The draft's save state, as a button: drafts save by themselves, and a
 * click (or Ctrl+S) saves at once.
 */
export function DraftStatusButton({
  store,
  onSave,
  disabled,
  sx,
}: {
  store: DraftSaveStore;
  onSave: () => void;
  disabled?: boolean;
  sx?: SxProps<Theme>;
}) {
  const state = useDraftSaveState(store);
  const view = draftSaveView(state);

  const tip =
    view === 'error'
      ? 'Your draft could not be saved on this device. Click to try again.'
      : view === 'saved' && state.savedAt
        ? `Saved on this device at ${timeOf(state.savedAt)}. Drafts save automatically as you write (${SHORTCUT}).`
        : view === 'pending'
          ? `Saving automatically in a moment. Click to save now (${SHORTCUT}).`
          : `Drafts save automatically as you write (${SHORTCUT}).`;

  return (
    <>
      {/* No tip while disabled: a disabled button gets no hover events. */}
      <Tooltip title={disabled ? '' : tip} describeChild>
        <Button
          variant="outlined"
          color={view === 'error' ? 'error' : 'primary'}
          onClick={onSave}
          disabled={disabled}
          startIcon={
            <Box
              component="span"
              aria-hidden
              sx={{
                width: 8,
                height: 8,
                mx: 0.5,
                borderRadius: '50%',
                bgcolor: disabled ? 'text.disabled' : DOT[view],
                boxShadow:
                  view === 'saved'
                    ? (theme) =>
                        `0 0 0 3px ${alpha(theme.palette.success.main, 0.2)}`
                    : 'none',
                animation:
                  view === 'saving'
                    ? `${pulse} 1s ease-in-out infinite`
                    : 'none',
                '@media (prefers-reduced-motion: reduce)': {
                  animation: 'none',
                },
              }}
            />
          }
          sx={[
            {
              borderRadius: '10px',
              textTransform: 'none',
              fontWeight: 600,
              whiteSpace: 'nowrap',
              minWidth: { sm: 150 },
            },
            ...(Array.isArray(sx) ? sx : [sx]),
          ]}
        >
          {LABEL[view]}
        </Button>
      </Tooltip>
      <Box component="span" role="status" sx={visuallyHidden}>
        {view === 'error' ? 'Your draft could not be saved.' : ''}
      </Box>
    </>
  );
}
