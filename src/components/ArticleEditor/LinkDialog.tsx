import { useEffect, useState } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
} from '@mui/material';
import { isAllowedLink } from './extensions';

interface LinkDialogProps {
  open: boolean;
  initialUrl: string;
  onClose: () => void;
  onSubmit: (url: string) => void;
  onRemove: () => void;
}

// "qortal.dev" becomes "https://qortal.dev"; qortal:// links stay as typed.
function completeUrl(value: string): string {
  const url = value.trim();
  if (!url || isAllowedLink(url) || /^[a-z][a-z0-9+.-]*:/i.test(url)) {
    return url;
  }
  return `https://${url}`;
}

export function LinkDialog({
  open,
  initialUrl,
  onClose,
  onSubmit,
  onRemove,
}: LinkDialogProps) {
  const [url, setUrl] = useState(initialUrl);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (open) {
      setUrl(initialUrl);
      setTouched(false);
    }
  }, [open, initialUrl]);

  const completed = completeUrl(url);
  const valid = isAllowedLink(completed);
  const showError = touched && !!url.trim() && !valid;

  const submit = () => {
    setTouched(true);
    if (valid) onSubmit(completed);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="xs"
      fullWidth
      // The editor takes the focus back itself, with the selection.
      disableRestoreFocus
    >
      <DialogTitle>{initialUrl ? 'Edit link' : 'Add link'}</DialogTitle>
      <DialogContent>
        <TextField
          autoFocus
          fullWidth
          margin="dense"
          label="Link address"
          placeholder="https:// or qortal://"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onBlur={() => setTouched(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              submit();
            }
          }}
          error={showError}
          helperText={
            showError
              ? 'Links must start with https://, http:// or qortal://'
              : ' '
          }
        />
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        {initialUrl && (
          <Button color="error" onClick={onRemove} sx={{ mr: 'auto' }}>
            Remove link
          </Button>
        )}
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={submit} disabled={!url.trim()}>
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}
