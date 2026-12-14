import { lazy, Suspense, type ComponentProps } from 'react';
import { Backdrop, CircularProgress } from '@mui/material';
import type { VideoMetadataDialog as VideoMetadataDialogType } from './VideoMetadataDialog';

// The dialog brings in the rich text editor (Quill), so it loads only when needed
const VideoMetadataDialog = lazy(() =>
  import('./VideoMetadataDialog').then((m) => ({
    default: m.VideoMetadataDialog,
  }))
);

type VideoMetadataDialogProps = ComponentProps<typeof VideoMetadataDialogType>;

/**
 * VideoMetadataDialog, mounted only while open. The dialog resets its fields
 * each time it opens, so unmounting it when closed changes nothing.
 */
export function LazyVideoMetadataDialog(props: VideoMetadataDialogProps) {
  if (!props.open) return null;

  return (
    <Suspense
      fallback={
        <Backdrop open sx={{ zIndex: (theme) => theme.zIndex.modal }}>
          <CircularProgress />
        </Backdrop>
      }
    >
      <VideoMetadataDialog {...props} />
    </Suspense>
  );
}
