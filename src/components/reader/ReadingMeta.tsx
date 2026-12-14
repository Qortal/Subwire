import { useMemo } from 'react';
import { Typography } from '@mui/material';
import { formatDuration, readingStats } from '../../utils/readingTime';

interface ReadingMetaProps {
  /** Article Markdown (decrypted when the article is a group article). */
  content?: string;
  /** The episode's videos and audios, with their loaded metadata. */
  videos?: MediaWithDuration[];
  audios?: MediaWithDuration[];
  type?: 'essay' | 'episode';
}

interface MediaWithDuration {
  /** Missing when the metadata failed to load. */
  metadata?: { duration?: number } | null;
}

// The first media whose length is known, and its kind. Published metadata
// often has duration 0, so those are skipped.
const findMediaLength = (
  videos: MediaWithDuration[] = [],
  audios: MediaWithDuration[] = []
): { duration: number; kind: 'video' | 'audio' } | null => {
  const media = [
    ...videos.map((m) => ({ m, kind: 'video' as const })),
    ...audios.map((m) => ({ m, kind: 'audio' as const })),
  ].find(({ m }) => (m.metadata?.duration ?? 0) > 0);
  return media
    ? { duration: media.m.metadata?.duration ?? 0, kind: media.kind }
    : null;
};

// Episodes with only a short description don't get a reading time.
const MIN_EPISODE_WORDS = 100;

const metaSx = { color: 'rgba(255, 255, 255, 0.8)', whiteSpace: 'nowrap' };

/**
 * "· 16 min read · 3,767 words" next to the date in the article hero.
 * Episodes show the media length instead when it is known.
 */
export const ReadingMeta = ({
  content,
  videos,
  audios,
  type,
}: ReadingMetaProps) => {
  const stats = useMemo(() => readingStats(content), [content]);
  const media = findMediaLength(videos, audios);

  if (media) {
    return (
      <Typography variant="body2" sx={metaSx}>
        · {formatDuration(media.duration)} {media.kind}
      </Typography>
    );
  }

  if (stats.words === 0) return null;
  if (type === 'episode' && stats.words < MIN_EPISODE_WORDS) return null;

  return (
    <>
      <Typography variant="body2" sx={metaSx}>
        · {stats.minutes} min read
      </Typography>
      <Typography
        variant="body2"
        sx={{ ...metaSx, display: { xs: 'none', sm: 'block' } }}
      >
        · {stats.words.toLocaleString()} {stats.words === 1 ? 'word' : 'words'}
      </Typography>
    </>
  );
};
