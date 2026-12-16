import { useMemo } from 'react';
import { Box, Skeleton, SxProps, Theme, Typography } from '@mui/material';
import { useSearchIndex } from '../../hooks/useSearchIndex';
import { useHiddenPublishers } from '../../hooks/useHiddenPublishers';
import { topAuthors } from '../../utils/searchWriters';
import { WriterChips } from './WriterResultCard';

const WRITER_CHIPS = 6;
// Roughly the widths of real name chips, so the placeholder wraps like them.
const WRITER_CHIP_WIDTHS = [128, 104, 150, 116, 96, 138];

// One row that scrolls sideways on phones, like the card rows below it,
// so the names don't push the page down
const chipRowSx = {
  flexWrap: { xs: 'nowrap', sm: 'wrap' },
  overflowX: { xs: 'auto', sm: 'visible' },
  // Edge to edge on phones, the chips still lined up with the text
  mx: { xs: -2, sm: 0 },
  px: { xs: 2, sm: 0 },
  scrollbarWidth: 'none',
  '&::-webkit-scrollbar': { display: 'none' },
  '& > *': { flexShrink: 0 },
} as const;

const WriterChipsSkeleton = () => (
  <Box sx={{ display: 'flex', gap: 1, ...chipRowSx }} aria-hidden>
    {WRITER_CHIP_WIDTHS.slice(0, WRITER_CHIPS).map((width, i) => (
      <Skeleton
        key={i}
        variant="rounded"
        width={width}
        height={32}
        sx={{ borderRadius: '8px' }}
      />
    ))}
  </Box>
);

/**
 * "Writers on SubWire": the most active writers, each opening their page.
 * It keeps its space while the search index loads, so what is below doesn't
 * jump when the names arrive, and leaves itself out when there are none.
 */
export const WritersOnSubWire = ({ sx }: { sx?: SxProps<Theme> }) => {
  const { snapshot: searchIndex, status } = useSearchIndex();
  const { hidden, isHidden } = useHiddenPublishers();
  const writers = useMemo(
    () =>
      topAuthors(searchIndex, WRITER_CHIPS + hidden.length)
        .filter((author) => !isHidden(author.name))
        .slice(0, WRITER_CHIPS),
    [searchIndex, hidden.length, isHidden]
  );
  const shows = searchIndex ? writers.length > 0 : status !== 'error';
  if (!shows) return null;

  return (
    <Box sx={sx}>
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ display: 'block', mb: 1, fontWeight: 600 }}
      >
        Writers on SubWire
      </Typography>
      {searchIndex ? (
        <WriterChips authors={writers} rowSx={chipRowSx} />
      ) : (
        <WriterChipsSkeleton />
      )}
    </Box>
  );
};
