import { Box, CircularProgress } from '@mui/material';

interface PageFallbackProps {
  // Pages shown without the header (article, author profile) fill the screen
  fullPage?: boolean;
}

/**
 * Shown while a page's code is being loaded.
 */
export function PageFallback({ fullPage = false }: PageFallbackProps) {
  return (
    <Box
      sx={{
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        minHeight: fullPage ? '100vh' : '50vh',
        backgroundColor: (theme) => theme.palette.background.default,
      }}
    >
      <CircularProgress size={fullPage ? 48 : 40} />
    </Box>
  );
}
