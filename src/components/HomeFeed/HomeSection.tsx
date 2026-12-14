import { ReactNode } from 'react';
import { Box, Button, Typography } from '@mui/material';
import { ArrowForward } from '@mui/icons-material';

interface HomeSectionProps {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Shown before the main action, for example a Clear button */
  secondaryAction?: ReactNode;
  children: ReactNode;
}

export const HomeSection = ({
  title,
  subtitle,
  actionLabel,
  onAction,
  secondaryAction,
  children,
}: HomeSectionProps) => (
  <Box component="section" sx={{ mb: { xs: 5, sm: 6 } }}>
    <Box
      sx={{
        display: 'flex',
        alignItems: { xs: 'flex-start', sm: 'flex-end' },
        justifyContent: 'space-between',
        flexDirection: { xs: 'column', sm: 'row' },
        gap: 1,
        mb: 2.5,
      }}
    >
      <Box>
        <Typography
          variant="h5"
          component="h2"
          fontWeight={700}
          sx={{ fontSize: { xs: '1.25rem', sm: '1.5rem' } }}
        >
          {title}
        </Typography>
        {subtitle && (
          <Typography variant="body2" color="text.secondary">
            {subtitle}
          </Typography>
        )}
      </Box>
      {(secondaryAction || (actionLabel && onAction)) && (
        <Box
          sx={{ display: 'flex', alignItems: 'center', gap: 1, flexShrink: 0 }}
        >
          {secondaryAction}
          {actionLabel && onAction && (
            <Button
              size="small"
              endIcon={<ArrowForward fontSize="small" />}
              onClick={onAction}
              sx={{
                textTransform: 'none',
                fontWeight: 600,
                flexShrink: 0,
                px: 1,
                mx: -1,
              }}
            >
              {actionLabel}
            </Button>
          )}
        </Box>
      )}
    </Box>
    {children}
  </Box>
);
