import { Box, Skeleton, Typography } from '@mui/material';
import { Favorite as LikeIcon } from '@mui/icons-material';
import { useCardLikers } from '../../hooks/useCardLikers';
import { PreviewHeading } from './EngagementPreview';
import { NamePills } from './NamePills';

// The like colour of the article page's heart.
const LIKE_COLOR = '#f91880';
// Names shown before the rest are summed up as "and N more".
const MAX_SHOWN = 8;

interface LikersPreviewProps {
  articleIdentifier: string;
  titleId: string;
}

/** "Liked by": who liked an article, newest first, each opening their page. */
export function LikersPreview({
  articleIdentifier,
  titleId,
}: LikersPreviewProps) {
  const { isReady, total, names, you } = useCardLikers(articleIdentifier);

  return (
    <>
      <PreviewHeading
        id={titleId}
        icon={<LikeIcon />}
        iconColor={LIKE_COLOR}
        detail={isReady && total > 0 ? total : undefined}
      >
        Liked by
      </PreviewHeading>
      {!isReady ? (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
          {[84, 64, 104].map((width) => (
            <Skeleton
              key={width}
              variant="rounded"
              width={width}
              height={24}
              sx={{ borderRadius: 999 }}
            />
          ))}
        </Box>
      ) : names.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          No likes yet.
        </Typography>
      ) : (
        <NamePills names={names} max={MAX_SHOWN} you={you} />
      )}
    </>
  );
}
