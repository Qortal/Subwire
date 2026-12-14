import { useMemo } from 'react';
import { Typography } from '@mui/material';
import { formatDuration, readingStats } from '../../utils/readingTime';

interface ReadingMetaProps {
  /** Article Markdown (decrypted when the article is a group article). */
  content?: string;
  /** Media length in seconds, for episodes. Ignored when 0 or missing. */
  duration?: number;
  /** 'video' or 'audio', used to label the duration. */
  mediaKind?: 'video' | 'audio';
  type?: 'essay' | 'episode';
}

// Episodes with only a short description don't get a reading time.
const MIN_EPISODE_WORDS = 100;

const metaSx = { color: 'rgba(255, 255, 255, 0.8)', whiteSpace: 'nowrap' };

/**
 * "· 16 min read · 3,767 words" next to the date in the article hero.
 * Episodes show the media length instead when it is known.
 */
export const ReadingMeta = ({
  content,
  duration,
  mediaKind,
  type,
}: ReadingMetaProps) => {
  const stats = useMemo(() => readingStats(content), [content]);

  if (duration && duration > 0) {
    return (
      <Typography variant="body2" sx={metaSx}>
        · {formatDuration(duration)} {mediaKind === 'audio' ? 'audio' : 'video'}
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
