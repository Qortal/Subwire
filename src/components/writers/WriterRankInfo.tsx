import { useState } from 'react';
import { Box, ClickAwayListener, IconButton, Tooltip } from '@mui/material';
import { InfoOutlined } from '@mui/icons-material';

/** How the writers are ordered, in plain words */
export const WRITER_RANK_EXPLANATION =
  'Writers are ranked by the likes their publications got from other readers. ' +
  'Liking your own work doesn’t count. When two writers have the same number ' +
  'of likes, the one with more publications comes first.';

/**
 * A small "i" beside a writers heading. Hovering or focusing it shows how the
 * writers are ranked, and so does a click or tap (again to close).
 */
export const WriterRankInfo = ({ size = 16 }: { size?: number }) => {
  const [open, setOpen] = useState(false);

  return (
    <ClickAwayListener onClickAway={() => setOpen(false)}>
      <Box component="span" sx={{ display: 'inline-flex' }}>
        <Tooltip
          open={open}
          onOpen={() => setOpen(true)}
          onClose={() => setOpen(false)}
          title={WRITER_RANK_EXPLANATION}
          arrow
          placement="bottom-start"
          enterDelay={150}
          slotProps={{
            tooltip: {
              sx: { maxWidth: 280, fontSize: 13, lineHeight: 1.5, p: 1.25 },
            },
          }}
        >
          <IconButton
            size="small"
            aria-label="How writers are ranked"
            onClick={() => setOpen((shown) => !shown)}
            sx={{
              p: 0.25,
              color: 'text.secondary',
              '&:hover': { color: 'primary.main' },
              '& svg': { fontSize: size },
            }}
          >
            <InfoOutlined />
          </IconButton>
        </Tooltip>
      </Box>
    </ClickAwayListener>
  );
};
