import { Fragment, ReactNode } from 'react';
import { Box, Typography } from '@mui/material';
import { FavoriteBorder as LikeIcon } from '@mui/icons-material';
import { formatDistanceToNow } from 'date-fns';
import { useGlobal } from 'qapp-core';
import { useCardLikeCount } from '../hooks/useCardLikeCount';
import { warmLikeIdentifier } from '../hooks/useCardLikers';
import { EngagementPreview } from './engagement/EngagementPreview';
import { LikersPreview } from './engagement/LikersPreview';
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
  // Keeps the text clear of the media badge in the card's bottom corner.
  reserveRight?: boolean;
  // Shown after the items, e.g. the comment count (it brings its own "·").
  trailing?: ReactNode;
}

// Room for the Video/Audio badge (up to about 160px wide with its size,
// 31px high, 12px from the card's corner), past the card's own padding.
const BADGE_SPACE = { width: 160, height: 28 };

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
  trailing,
}: ArticleCardMetaProps) => {
  const likeCount = useCardLikeCount(identifier);
  const { identifierOperations } = useGlobal();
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

  // Outside `items`, so it keeps its place (and an open preview) when the
  // items before it change as the article loads. Its "·" is an item of its
  // own, as between the others, so a line that wraps there starts with the
  // count and the "·" ends the line above.
  const likes = likeCount ? (
    <>
      <span aria-hidden="true">·</span>
      <EngagementPreview
        label={`${likeCount} ${likeCount === 1 ? 'like' : 'likes'}, show who liked`}
        width={280}
        onWarm={() => warmLikeIdentifier(identifierOperations, identifier)}
        renderContent={(titleId) => (
          <LikersPreview articleIdentifier={identifier} titleId={titleId} />
        )}
      >
        <LikeIcon sx={{ fontSize: 13 }} />
        {likeCount}
      </EngagementPreview>
    </>
  ) : null;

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
      }}
    >
      {items.map((item, index) => (
        <Fragment key={index}>
          {index > 0 && <span aria-hidden="true">·</span>}
          {item}
        </Fragment>
      ))}
      {likes}
      {trailing}
      {reserveRight && (
        // Holds the badge's place on the last row. When the text leaves too
        // little room, it wraps to a row of its own below the text, however
        // wide the badge is with its file size.
        <Box
          component="span"
          aria-hidden="true"
          sx={{ width: BADGE_SPACE.width, height: BADGE_SPACE.height }}
        />
      )}
    </Typography>
  );
};
