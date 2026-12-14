import { Box, Button, Typography } from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';

interface LoadRetryNoticeProps {
  title: string;
  message?: string;
  onRetry?: () => void;
  retryLabel?: string;
}

/** A short message with a Retry button, for loads that are slow or failed. */
export function LoadRetryNotice({
  title,
  message,
  onRetry,
  retryLabel = 'Retry',
}: LoadRetryNoticeProps) {
  return (
    <Box
      role="status"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
        gap: 1,
        padding: 3,
      }}
    >
      <Typography variant="subtitle1" fontWeight={600} color="text.primary">
        {title}
      </Typography>
      {message && (
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ maxWidth: 420, lineHeight: 1.5 }}
        >
          {message}
        </Typography>
      )}
      {onRetry && (
        <Button
          variant="outlined"
          size="small"
          startIcon={<RefreshIcon />}
          onClick={onRetry}
          sx={{ mt: 1, textTransform: 'none', borderRadius: '20px' }}
        >
          {retryLabel}
        </Button>
      )}
    </Box>
  );
}
