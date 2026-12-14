import { lazy, Suspense, type ComponentProps } from 'react';
import {
  Backdrop,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from '@mui/material';
import type { VideoMetadataDialog as VideoMetadataDialogType } from './VideoMetadataDialog';
import { LoadErrorBoundary } from './LoadErrorBoundary';

// The dialog brings in the rich text editor (Quill), so it loads only when needed
const loadDialog = () =>
  lazy(() =>
    import('./VideoMetadataDialog').then((m) => ({
      default: m.VideoMetadataDialog,
    }))
  );
let VideoMetadataDialog = loadDialog();

type VideoMetadataDialogProps = ComponentProps<typeof VideoMetadataDialogType>;

/**
 * VideoMetadataDialog, mounted only while open. The dialog resets its fields
 * each time it opens, so unmounting it when closed changes nothing.
 */
export function LazyVideoMetadataDialog(props: VideoMetadataDialogProps) {
  if (!props.open) return null;

  return (
    <LoadErrorBoundary
      onError={() => {
        // A failed load is remembered, so start a fresh one for the next try
        VideoMetadataDialog = loadDialog();
      }}
      fallback={(retry) => (
        <Dialog
          open
          onClose={() => props.onClose(false)}
          maxWidth="xs"
          fullWidth
        >
          <DialogTitle>Video details couldn't open</DialogTitle>
          <DialogContent>
            <Typography variant="body2" color="text.secondary">
              Your post is still here. Check your connection and try again. If
              it keeps happening, keep a copy of your text, then reload SubWire.
            </Typography>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => props.onClose(false)}>Close</Button>
            <Button variant="contained" onClick={retry}>
              Try again
            </Button>
          </DialogActions>
        </Dialog>
      )}
    >
      <Suspense
        fallback={
          <Backdrop open sx={{ zIndex: (theme) => theme.zIndex.modal }}>
            <CircularProgress />
          </Backdrop>
        }
      >
        <VideoMetadataDialog {...props} />
      </Suspense>
    </LoadErrorBoundary>
  );
}
