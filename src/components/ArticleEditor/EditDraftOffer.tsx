import { Alert, Button } from '@mui/material';

/** Offers the changes saved from an earlier editing session. */
export function EditDraftOffer({
  updatedAt,
  onRestore,
  onDiscard,
}: {
  updatedAt: number;
  onRestore: () => void;
  onDiscard: () => void;
}) {
  const when = new Date(updatedAt).toLocaleString([], {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  return (
    <Alert
      severity="info"
      sx={{ mb: 3, alignItems: 'center', flexWrap: 'wrap' }}
      action={
        <>
          <Button color="inherit" size="small" onClick={onDiscard}>
            Discard
          </Button>
          <Button
            color="inherit"
            size="small"
            variant="outlined"
            onClick={onRestore}
          >
            Restore
          </Button>
        </>
      }
    >
      You have unsaved changes from {when}.
    </Alert>
  );
}
