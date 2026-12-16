import { useState } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from '@mui/material';
import type { DraftAutosave } from './useDraftAutosave';

/** Asks before leaving the page while the latest changes are not saved. */
export function UnsavedChangesDialog({
  autosave,
}: {
  autosave: DraftAutosave;
}) {
  const { blocker } = autosave;
  const [saving, setSaving] = useState(false);
  const open = blocker.state === 'blocked';

  const saveAndLeave = async () => {
    setSaving(true);
    const saved = await autosave.saveNow();
    setSaving(false);
    if (saved && blocker.state === 'blocked') blocker.proceed();
  };

  const leave = () => {
    autosave.stop();
    if (blocker.state === 'blocked') blocker.proceed();
  };

  return (
    <Dialog
      open={open}
      onClose={() => blocker.state === 'blocked' && blocker.reset()}
      maxWidth="xs"
      fullWidth
    >
      <DialogTitle>Leave this page?</DialogTitle>
      <DialogContent>
        <DialogContentText>
          Your latest changes haven&apos;t been saved as a draft yet.
          {autosave.status === 'error' &&
            ' The last attempt to save them failed.'}
        </DialogContentText>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2, flexWrap: 'wrap', gap: 1 }}>
        <Button
          color="error"
          onClick={leave}
          disabled={saving}
          sx={{ mr: 'auto' }}
        >
          Leave without saving
        </Button>
        <Button
          onClick={() => blocker.state === 'blocked' && blocker.reset()}
          disabled={saving}
        >
          Stay
        </Button>
        <Button variant="contained" onClick={saveAndLeave} disabled={saving}>
          {saving ? 'Saving…' : 'Save and leave'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
