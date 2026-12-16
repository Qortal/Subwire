import { useMemo } from 'react';
import {
  Box,
  Button,
  Skeleton,
  SxProps,
  Theme,
  Typography,
} from '@mui/material';
import { ArrowForward } from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useIndexLikes } from '../../hooks/useIndexLikes';
import { useHiddenPublishers } from '../../hooks/useHiddenPublishers';
import { popularAuthors } from '../../utils/searchWriters';
import { likesByWriter } from '../../utils/writerLikes';
import { WriterChips } from './WriterResultCard';
import { WriterRankInfo } from '../writers/WriterRankInfo';

const WRITER_CHIPS = 10;
// Roughly the widths of real name chips, so the placeholder wraps like them.
const WRITER_CHIP_WIDTHS = [128, 104, 150, 116, 96, 138, 112, 124, 100, 144];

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

/** The quiet link at the end of the row, to every writer */
const SeeMoreWriters = () => {
  const navigate = useNavigate();
  return (
    <Button
      size="small"
      endIcon={<ArrowForward sx={{ fontSize: '16px !important' }} />}
      onClick={() => navigate('/writers')}
      sx={{
        height: 32,
        px: 1.25,
        borderRadius: '8px',
        color: 'text.secondary',
        fontWeight: 500,
        textTransform: 'none',
        whiteSpace: 'nowrap',
        '&:hover': { color: 'primary.main' },
      }}
    >
      See more
    </Button>
  );
};

/**
 * "Top 10 writers on SubWire": the most liked writers, by the likes their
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
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 1 }}>
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ fontWeight: 600 }}
        >
          Top 10 writers on SubWire
        </Typography>
        <WriterRankInfo size={15} />
      </Box>
      {isReady ? (
        <WriterChips
          authors={writers}
          rowSx={chipRowSx}
          trailing={<SeeMoreWriters />}
        />
      ) : (
        <WriterChipsSkeleton />
      )}
    </Box>
  );
};
