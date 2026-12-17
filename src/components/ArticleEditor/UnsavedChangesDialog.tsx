import { useEffect, useRef, useState } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from '@mui/material';
import type { DraftAutosave } from './useDraftAutosave';

/**
 * Leaving the page with changes not saved yet: saves them first and goes
 * on. Asks only when that save fails, so nothing is lost without a word.
 */
export function UnsavedChangesDialog({
  autosave,
}: {
  autosave: DraftAutosave;
}) {
  const { blocker, saveNow, stop } = autosave;
  const blockerRef = useRef(blocker);
  blockerRef.current = blocker;
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const blocked = blocker.state === 'blocked';

  const trySave = async () => {
    setSaving(true);
    const saved = await saveNow();
    setSaving(false);
    const current = blockerRef.current;
    if (current.state !== 'blocked') return;
    if (saved) {
      setFailed(false);
      current.proceed();
    } else {
      setFailed(true);
    }
  };

  useEffect(() => {
    if (!blocked) {
      setFailed(false);
      return;
    }
    void trySave();
    // Once for each blocked navigation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocked]);

  const stay = () => {
    if (blockerRef.current.state === 'blocked') blockerRef.current.reset();
  };

  const leave = () => {
    stop();
    if (blockerRef.current.state === 'blocked') blockerRef.current.proceed();
  };

  return (
    <Dialog open={blocked && failed} onClose={stay} maxWidth="xs" fullWidth>
      <DialogTitle>Your draft could not be saved</DialogTitle>
      <DialogContent>
        <DialogContentText>
          Your latest changes are not saved on this device yet. If you leave
          now, they will be lost.
        </DialogContentText>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2, flexWrap: 'wrap', gap: 1 }}>
        <Button
          color="error"
          onClick={leave}
          disabled={saving}
          sx={{ mr: 'auto' }}
        >
          Leave anyway
        </Button>
        <Button onClick={stay} disabled={saving}>
          Stay
        </Button>
        <Button
          variant="contained"
          onClick={() => void trySave()}
          disabled={saving}
        >
          {saving ? 'Saving…' : 'Try again'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
