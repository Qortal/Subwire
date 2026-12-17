import { ReactNode, useId } from 'react';
import { Box, Paper, Typography } from '@mui/material';

interface SettingsSectionProps {
  title: string;
  icon: ReactNode;
  description?: string;
  /** Shown at the right of the title, for example a "New" chip */
  titleAction?: ReactNode;
  id?: string;
  children: ReactNode;
}

/** A titled card on the Settings page. */
export const SettingsSection = ({
  title,
  icon,
  description,
  titleAction,
  id,
  children,
}: SettingsSectionProps) => {
  const headingId = useId();
  return (
    <Paper
      component="section"
      id={id}
      aria-labelledby={headingId}
      variant="outlined"
      sx={{
        borderRadius: '16px',
        px: { xs: 2, sm: 3 },
        py: { xs: 2, sm: 2.5 },
        // Clears the sticky header when the page jumps to a section
        scrollMarginTop: 88,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
        <Box
          aria-hidden
          sx={{
            display: 'flex',
            color: 'primary.main',
            '& svg': { fontSize: 22 },
          }}
        >
          {icon}
        </Box>
        <Typography
          id={headingId}
          variant="h5"
          component="h2"
          fontWeight={700}
          sx={{ fontSize: '1.1rem', flex: 1, minWidth: 0 }}
        >
          {title}
        </Typography>
        {titleAction}
      </Box>
      {description && (
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ mt: 0.5, ml: { sm: 4.5 } }}
        >
          {description}
        </Typography>
      )}
      <Box sx={{ mt: 1.5 }}>{children}</Box>
    </Paper>
  );
};

interface SettingRowProps {
  label: string;
  description?: ReactNode;
  /** ids for the control's aria-labelledby and aria-describedby */
  labelId?: string;
  descriptionId?: string;
  control: ReactNode;
  /** Puts the control under the text, for wide controls */
  stacked?: boolean;
}

/** One setting: its label and description on the left, the control right. */
export const SettingRow = ({
  label,
  description,
  labelId,
  descriptionId,
  control,
  stacked,
}: SettingRowProps) => (
  <Box
    className="settings-row"
    sx={{
      display: 'flex',
      flexDirection: stacked ? 'column' : 'row',
      alignItems: stacked ? 'stretch' : 'center',
      justifyContent: 'space-between',
      gap: stacked ? 1.25 : { xs: 2, sm: 3 },
      py: 1.75,
      ml: { sm: 4.5 },
      '.settings-row + &': { borderTop: 1, borderColor: 'divider' },
    }}
  >
    <Box sx={{ minWidth: 0 }}>
      <Typography id={labelId} variant="body1" fontWeight={600}>
        {label}
      </Typography>
      {description && (
        <Typography
          id={descriptionId}
          variant="body2"
          color="text.secondary"
          component="div"
        >
          {description}
        </Typography>
      )}
    </Box>
    <Box
      sx={{
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: stacked ? 'flex-start' : 'flex-end',
      }}
    >
      {control}
    </Box>
  </Box>
);
