import { useMemo } from 'react';
import { Box, Skeleton, SxProps, Theme, Typography } from '@mui/material';
import { useIndexLikes } from '../../hooks/useIndexLikes';
import { useHiddenPublishers } from '../../hooks/useHiddenPublishers';
import { popularAuthors } from '../../utils/searchWriters';
import { likesByWriter } from '../../utils/writerLikes';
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
 * "Writers on SubWire": the most liked writers, by the likes their
 * publications got from other readers, each opening their page. It keeps its
 * space while the search index and the likes load, so what is below doesn't
 * jump and the names don't change places when the likes arrive, and leaves
 * itself out when there are none.
 */
export const WritersOnSubWire = ({ sx }: { sx?: SxProps<Theme> }) => {
  const {
    snapshot: searchIndex,
    status,
    likes,
    isLoading: isLoadingLikes,
  } = useIndexLikes();
  const { hidden, isHidden } = useHiddenPublishers();
  const writerLikes = useMemo(
    () => (searchIndex && likes ? likesByWriter(searchIndex, likes) : null),
    [searchIndex, likes]
  );
  const writers = useMemo(
    () =>
      popularAuthors(searchIndex, writerLikes, WRITER_CHIPS + hidden.length)
        .filter((author) => !isHidden(author.name))
        .slice(0, WRITER_CHIPS),
    [searchIndex, writerLikes, hidden.length, isHidden]
  );
  // Without likes (their search failed), the most active writers
  const isReady = !!searchIndex && !isLoadingLikes;
  const shows = isReady ? writers.length > 0 : status !== 'error';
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
      {isReady ? (
        <WriterChips authors={writers} rowSx={chipRowSx} />
      ) : (
        <WriterChipsSkeleton />
      )}
    </Box>
  );
};
