import { Fragment, ReactNode } from 'react';
import { Box, Typography } from '@mui/material';
import { FavoriteBorder as LikeIcon } from '@mui/icons-material';
import { formatDistanceToNow } from 'date-fns';
import { useCardLikeCount } from '../hooks/useCardLikeCount';
import {
  formatMediaDuration,
  getReadingMinutes,
  wasEdited,
} from '../utils/cardMeta';
import { getKnownMediaDuration } from '../utils/mediaDurations';

interface CardMedia {
  identifier: string;
  name?: string;
  duration?: number;
}

interface ArticleCardMetaProps {
  name: string;
  identifier: string;
  created?: number;
  updated?: number;
  timeAgo: string;
  // Unknown while the card only has the search result.
  type?: 'essay' | 'episode';
  content?: string;
  media?: CardMedia[];
  // Keeps the text clear of the media badge in the card's corner.
  reserveRight?: boolean;
}

/**
 * The card's small print: "Essay · 6 min read · 3 days ago · edited · ♡ 4".
 */
export const ArticleCardMeta = ({
  name,
  identifier,
  created,
  updated,
  timeAgo,
  type,
  content,
  media,
  reserveRight,
}: ArticleCardMetaProps) => {
  const likeCount = useCardLikeCount(identifier);
  const items: ReactNode[] = [];

  if (type === 'episode') {
    const firstMedia = media?.[0];
    const duration = formatMediaDuration(
      firstMedia?.duration ??
        getKnownMediaDuration(firstMedia?.name || name, firstMedia?.identifier)
    );
    items.push(duration ? `Episode · ${duration}` : 'Episode');
  } else if (type === 'essay') {
    const minutes = getReadingMinutes(content);
    items.push(minutes ? `Essay · ${minutes} min read` : 'Essay');
  }

  items.push(timeAgo);

  if (updated && wasEdited(created, updated)) {
    items.push(
      <span
        title={`Edited ${formatDistanceToNow(updated, { addSuffix: true })}`}
      >
        edited
      </span>
    );
  }

  if (likeCount) {
    const label = `${likeCount} ${likeCount === 1 ? 'like' : 'likes'}`;
    items.push(
      <Box
        component="span"
        title={label}
        aria-label={label}
        sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25 }}
      >
        <LikeIcon sx={{ fontSize: 13 }} />
        {likeCount}
      </Box>
    );
  }

  return (
    <Typography
      variant="caption"
      color="text.secondary"
      component="div"
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: 0.5,
        fontSize: '0.75rem',
        whiteSpace: 'nowrap',
        pr: reserveRight ? '115px' : 0,
      }}
    >
      {items.map((item, index) => (
        <Fragment key={index}>
          {index > 0 && <span aria-hidden="true">·</span>}
          {item}
        </Fragment>
      ))}
    </Typography>
  );
};
