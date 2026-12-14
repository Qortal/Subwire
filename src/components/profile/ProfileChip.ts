import { Chip } from '@mui/material';
import { styled } from '@mui/material/styles';

/** A chip in a writer's page header: subscribers, likes, tips. */
export const ProfileChip = styled(Chip)(({ theme }) => ({
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.15)'
      : 'rgba(0, 0, 0, 0.08)',
  color: theme.palette.text.primary,
  fontWeight: 600,
  fontSize: '0.9rem',
  padding: theme.spacing(0.5, 1),
  height: 'auto',
  '& .MuiChip-icon': {
    color: theme.palette.primary.main,
  },
  [theme.breakpoints.down('sm')]: {
    fontSize: '0.8rem',
    padding: theme.spacing(0.4, 0.8),
  },
}));
