import { Box, Skeleton } from '@mui/material';

/** Shown while the editor's code loads. */
export function EditorSkeleton() {
  return (
    <Box sx={{ minHeight: '50vh', pt: 1 }} aria-busy="true">
      <Skeleton variant="text" sx={{ fontSize: '1.125rem', width: '92%' }} />
      <Skeleton variant="text" sx={{ fontSize: '1.125rem', width: '86%' }} />
      <Skeleton variant="text" sx={{ fontSize: '1.125rem', width: '70%' }} />
      <Skeleton
        variant="rounded"
        height={48}
        sx={{ mt: 4, mx: 'auto', maxWidth: 520, borderRadius: 10 }}
      />
    </Box>
  );
}
