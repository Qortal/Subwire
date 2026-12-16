import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Box, Button, Typography } from '@mui/material';

interface LoadErrorBoundaryProps {
  children: ReactNode;
  // Shown instead of the default message; gets a function to try again
  fallback?: (retry: () => void) => ReactNode;
  // Called once when an error is caught
  onError?: () => void;
  // Pages shown without the header (article, author profile) fill the screen
  fullPage?: boolean;
}

interface LoadErrorBoundaryState {
  hasError: boolean;
}

/**
 * Catches errors from code that is loaded on demand (for example when the
 * app was updated while it was open and an old file is gone), so only that
 * part shows a message instead of the whole app.
 */
export class LoadErrorBoundary extends Component<
  LoadErrorBoundaryProps,
  LoadErrorBoundaryState
> {
  state: LoadErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): LoadErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Failed to load part of SubWire', error, info);
    this.props.onError?.();
  }

  retry = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    if (this.props.fallback) return this.props.fallback(this.retry);

    return (
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'center',
          gap: 2,
          px: 3,
          textAlign: 'center',
          minHeight: this.props.fullPage ? '100vh' : '50vh',
          backgroundColor: (theme) => theme.palette.background.default,
        }}
      >
        <Typography variant="h6" color="text.primary">
          This page couldn't load
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Check your connection, then reload to try again.
        </Typography>
        <Button variant="contained" onClick={() => window.location.reload()}>
          Reload
        </Button>
      </Box>
    );
  }
}
