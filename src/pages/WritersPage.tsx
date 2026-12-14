import { useEffect, useMemo, useState } from 'react';
import { Box, Button, Container, Typography } from '@mui/material';
import { ExpandMore } from '@mui/icons-material';
import { useIndexLikes } from '../hooks/useIndexLikes';
import { useHiddenPublishers } from '../hooks/useHiddenPublishers';
import { rankedAuthors } from '../utils/searchWriters';
import { likesByWriter } from '../utils/writerLikes';
import { rowTime, type IndexedPublication } from '../utils/searchIndex';
import { LoadRetryNotice } from '../components/LoadRetryNotice';
import { WriterRankInfo } from '../components/writers/WriterRankInfo';
import {
  POSTERS_PER_WRITER,
  WriterTile,
  WriterTileSkeleton,
} from '../components/writers/WriterTile';

const PAGE_SIZE = 24;
const SKELETON_TILES = 6;

const wallSx = {
  display: 'grid',
  gridTemplateColumns: {
    xs: '1fr',
    sm: 'repeat(2, minmax(0, 1fr))',
    md: 'repeat(3, minmax(0, 1fr))',
  },
  gap: { xs: 2, sm: 2.5 },
} as const;

/**
 * Every writer on SubWire, the most liked first, as a wall of tiles with
 * their bio and posters of their newest publications. Shown a page of
 * writers at a time.
 */
export const WritersPage = () => {
  const { snapshot, status, likes, isLoading, ensure } = useIndexLikes();
  const { isHidden } = useHiddenPublishers();
  const [shown, setShown] = useState(PAGE_SIZE);

  useEffect(() => {
    ensure();
  }, [ensure]);

  const writerLikes = useMemo(
    () => (snapshot && likes ? likesByWriter(snapshot, likes) : null),
    [snapshot, likes]
  );
  const writers = useMemo(
    () =>
      rankedAuthors(snapshot, writerLikes).filter(
        ({ author }) => !isHidden(author.name)
      ),
    [snapshot, writerLikes, isHidden]
  );
  // Each writer's newest publications, those with a title first (a fully
  // encrypted one has none to show)
  const postersByWriter = useMemo(() => {
    const byWriter = new Map<string, IndexedPublication[]>();
    if (!snapshot) return byWriter;
    const newest = [...snapshot.rows].sort(
      (a, b) => Number(!!b.title) - Number(!!a.title) || rowTime(b) - rowTime(a)
    );
    for (const row of newest) {
      const rows = byWriter.get(row.fName) ?? [];
      if (rows.length < POSTERS_PER_WRITER) {
        rows.push(row);
        byWriter.set(row.fName, rows);
      }
    }
    return byWriter;
  }, [snapshot]);

  const isReady = !!snapshot && !isLoading;

  return (
    <Container
      maxWidth="lg"
      sx={{ py: { xs: 3, sm: 5 }, px: { xs: 2, sm: 3 } }}
    >
      <Box sx={{ mb: { xs: 3, sm: 4 } }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
          <Typography
            variant="h4"
            component="h1"
            fontWeight={800}
            sx={{ fontSize: { xs: '1.6rem', sm: '2.1rem' } }}
          >
            Writers on SubWire
          </Typography>
          <WriterRankInfo size={20} />
        </Box>
        <Typography variant="body1" color="text.secondary" sx={{ mt: 0.5 }}>
          {isReady && writers.length > 0
            ? `${writers.length} ${writers.length === 1 ? 'writer' : 'writers'}, the most liked first.`
            : 'The people publishing on SubWire, the most liked first.'}
        </Typography>
      </Box>

      {status === 'error' && !snapshot ? (
        <LoadRetryNotice
          title="Couldn’t load the writers"
          message="The list of publications didn’t load. Check your connection to the node and try again."
          onRetry={ensure}
        />
      ) : !isReady ? (
        <Box sx={wallSx} role="status" aria-label="Loading writers">
          {Array.from({ length: SKELETON_TILES }, (_, i) => (
            <WriterTileSkeleton key={i} />
          ))}
        </Box>
      ) : writers.length === 0 ? (
        <LoadRetryNotice
          title="No writers yet"
          message="Once someone publishes on SubWire, they show up here."
        />
      ) : (
        <>
          <Box sx={wallSx}>
            {writers.slice(0, shown).map(({ key, author }, index) => (
              <WriterTile
                key={key}
                rank={index + 1}
                author={author}
                likes={writerLikes?.get(key)}
                hasProfile={snapshot.profileNames.has(key)}
                posters={postersByWriter.get(key) ?? []}
              />
            ))}
          </Box>
          {shown < writers.length && (
            <Box sx={{ display: 'flex', justifyContent: 'center', mt: 4 }}>
              <Button
                variant="outlined"
                endIcon={<ExpandMore />}
                onClick={() => setShown((count) => count + PAGE_SIZE)}
                sx={{ borderRadius: '999px', px: 3, textTransform: 'none' }}
              >
                Show more writers
              </Button>
            </Box>
          )}
        </>
      )}
    </Container>
  );
};
