import { alpha } from '@mui/material/styles';

/** Gold, silver and bronze for the first three, the theme's blue after */
export const rankColors = (rank: number, primary: string) => {
  if (rank === 1) return { bg: '#F5C542', fg: '#3D2E00' };
  if (rank === 2) return { bg: '#C9D1DB', fg: '#25303B' };
  if (rank === 3) return { bg: '#D9935B', fg: '#3A1D05' };
  return { bg: alpha(primary, 0.92), fg: '#fff' };
};
