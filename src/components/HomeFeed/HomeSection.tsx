import { ReactNode, Ref } from 'react';
import { Box, Button, Typography } from '@mui/material';
import { ArrowForward } from '@mui/icons-material';

interface SectionHeadingProps {
  id?: string;
  ref?: Ref<HTMLHeadingElement | null>;
  children: ReactNode;
}

/** A Home section's heading, which focus can land on */
export const SectionHeading = ({ id, ref, children }: SectionHeadingProps) => (
  <Typography
    ref={ref}
    id={id}
    variant="h5"
    component="h2"
    fontWeight={700}
    // Focus lands here when a section above or below it goes away, or when
    // a link scrolls to it
    tabIndex={-1}
    sx={{
      fontSize: { xs: '1.25rem', sm: '1.5rem' },
      // Clears the sticky header when focus scrolls the heading in
      scrollMarginTop: 88,
      '&:focus': { outline: 'none' },
      '&:focus-visible': {
        outline: '2px solid',
        outlineColor: 'primary.main',
        outlineOffset: 2,
        borderRadius: 1,
      },
    }}
  >
    {children}
  </Typography>
);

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
        <SectionHeading>{title}</SectionHeading>
        {subtitle && (
          <Typography variant="body2" color="text.secondary">
            {subtitle}
          </Typography>
        )}
      </Box>
      {(secondaryAction || (actionLabel && onAction)) && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            flexShrink: 0,
            // The last button's text lines up with the cards' right edge
            mr: { sm: -1 },
          }}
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
                ml: -1,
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
