import { Alert, Button, SxProps, Theme } from '@mui/material';
import { VisibilityOffOutlined as HiddenIcon } from '@mui/icons-material';
import { useHiddenPublishers } from '../hooks/useHiddenPublishers';

interface HiddenPublisherNoticeProps {
  name: string | undefined;
  sx?: SxProps<Theme>;
}

/**
 * A quiet note on a hidden publisher's own page or article, with Unhide.
 * Renders nothing when the publisher isn't hidden.
 */
export const HiddenPublisherNotice = ({
  name,
  sx,
}: HiddenPublisherNoticeProps) => {
  const { isHidden, unhide } = useHiddenPublishers();
  if (!name || !isHidden(name)) return null;

  return (
    <Alert
      severity="info"
      variant="outlined"
      icon={<HiddenIcon fontSize="inherit" />}
      action={
        <Button
          color="inherit"
          size="small"
          onClick={() => unhide(name)}
          sx={{ textTransform: 'none', fontWeight: 600, whiteSpace: 'nowrap' }}
        >
          Unhide
        </Button>
      }
      sx={[
        {
          borderRadius: 2,
          alignItems: 'center',
          color: 'text.secondary',
          borderColor: 'divider',
          bgcolor: 'background.paper',
          '& .MuiAlert-icon': { color: 'text.secondary' },
          '& .MuiAlert-message': { minWidth: 0 },
          '& .MuiAlert-action': { flexShrink: 0, pl: 1 },
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      You&apos;ve hidden {name}. Their publications don&apos;t show in Discover,
      Home or search.
    </Alert>
  );
};
