import { Theme } from '@mui/material/styles';

/** For a round button floating over a page, beside back and search */
export const floatingMenuButtonSx = {
  bgcolor: 'background.paper',
  boxShadow: (theme: Theme) =>
    theme.palette.mode === 'light'
      ? '0 2px 8px rgba(0, 0, 0, 0.1)'
      : '0 2px 8px rgba(0, 0, 0, 0.4)',
  transition: 'all 0.2s ease',
  '&:hover': {
    bgcolor: 'background.paper',
    transform: 'scale(1.05)',
  },
} as const;
