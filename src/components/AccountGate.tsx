import { ReactNode } from 'react';
import { Box, CircularProgress, Typography } from '@mui/material';
import { useIsAccountLoading } from '../hooks/useAccountStatus';

interface AccountGateProps {
  children: ReactNode;
}

/**
 * Holds back a page that needs the account (writing, editing, your
 * publications) until the account is known, with a small inline placeholder.
 * The header and the rest of the app stay usable meanwhile.
 */
export const AccountGate = ({ children }: AccountGateProps) => {
  const isAccountLoading = useIsAccountLoading();

  if (!isAccountLoading) {
    return <>{children}</>;
  }

  return (
    <Box
      role="status"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
        py: { xs: 8, sm: 12 },
        px: 2,
      }}
    >
      <CircularProgress size={32} />
      <Typography variant="body2" color="text.secondary">
        Loading your account…
      </Typography>
    </Box>
  );
};
