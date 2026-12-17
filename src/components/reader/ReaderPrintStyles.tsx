import { GlobalStyles } from '@mui/material';

/**
 * Print rules for the article page: black text on white, no backgrounds or
 * shadows (so the white hero title stays readable), and no buttons or
 * floating controls.
 */
export const ReaderPrintStyles = () => (
  <GlobalStyles
    styles={{
      '@media print': {
        'html, body, #root': { background: '#fff !important' },
        '*, *::before, *::after': {
          color: '#000 !important',
          backgroundColor: 'transparent !important',
          backgroundImage: 'none !important',
          textShadow: 'none !important',
          boxShadow: 'none !important',
        },
        '[data-reader-no-print], .MuiButtonBase-root, .MuiSkeleton-root': {
          display: 'none !important',
        },
        'img, pre, blockquote': { breakInside: 'avoid' },
        'h1, h2, h3': { breakAfter: 'avoid' },
        a: { textDecoration: 'underline' },
      },
    }}
  />
);
