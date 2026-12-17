import {
  Box,
  Button,
  Card,
  CardActionArea,
  Skeleton,
  Typography,
} from '@mui/material';
import { alpha, Theme } from '@mui/material/styles';
import { useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import {
  AuthorPublication,
  useMoreFromAuthor,
} from '../../hooks/useMoreFromAuthor';
import { useArticleCover } from '../../hooks/useArticleCover';

interface MoreFromAuthorProps {
  name: string;
  excludeIdentifier?: string;
}

const clampLines = (lines: number) => ({
  display: '-webkit-box',
  WebkitLineClamp: lines,
  WebkitBoxOrient: 'vertical' as const,
  overflow: 'hidden',
});

const gridSx = {
  display: 'grid',
  gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' },
  gap: 2,
};

const PublicationCard = ({ item }: { item: AuthorPublication }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const cardRef = useRef<HTMLDivElement>(null);
  const cover = useArticleCover(item.name, item.identifier, cardRef, item.size);
  const title = item.metadata?.title?.trim() || 'Untitled';
  const subtitle = item.metadata?.description?.trim();
  // Over a cover, text.secondary can fall below 4.5:1, so the quiet text
  // uses a softened text.primary instead
  const quietColor = cover
    ? (theme: Theme) => alpha(theme.palette.text.primary, 0.75)
    : 'text.secondary';

  return (
    <Card
      ref={cardRef}
      variant="outlined"
      sx={{ borderRadius: 3, height: '100%', position: 'relative' }}
    >
      {cover && (
        <Box
          aria-hidden
          sx={({ palette }) => {
            const paper = palette.background.paper;
            const wash = palette.mode === 'dark' ? 0.85 : 0.9;
            return {
              position: 'absolute',
              inset: 0,
              overflow: 'hidden',
              pointerEvents: 'none',
              // The cover as soft colour under a wash of the card colour. The
              // wash stays strong wherever there is text and eases only in the
              // bottom padding
              '&::after': {
                content: '""',
                position: 'absolute',
                inset: 0,
                background: `linear-gradient(180deg, ${alpha(paper, wash)} 0%, ${alpha(
                  paper,
                  wash - 0.03
                )} calc(100% - 16px), ${alpha(paper, wash - 0.2)} 100%)`,
              },
              '@keyframes moreFromCoverIn': {
                from: { opacity: 0 },
                to: { opacity: 1 },
              },
              animation: 'moreFromCoverIn 0.4s ease',
              '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
            };
          }}
        >
          <Box
            component="img"
            src={cover}
            alt=""
            decoding="async"
            sx={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              filter: 'blur(8px) saturate(1.2)',
              // Hides the blurred edge
              transform: 'scale(1.15)',
            }}
          />
        </Box>
      )}
      <CardActionArea
        onClick={() =>
          navigate(
            `/publication/${encodeURIComponent(item.name)}/${encodeURIComponent(item.identifier)}`,
            {
              state: { from: location.pathname },
            }
          )
        }
        sx={{
          position: 'relative',
          height: '100%',
          p: 2,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'stretch',
          justifyContent: 'flex-start',
          gap: 0.75,
        }}
      >
        <Typography variant="caption" sx={{ color: quietColor }}>
          {item.type === 'episode' ? 'Episode' : 'Essay'} ·{' '}
          {formatDistanceToNow(item.created, { addSuffix: true })}
        </Typography>
        <Typography
          variant="subtitle1"
          fontWeight={700}
          sx={{ lineHeight: 1.35, ...clampLines(2) }}
        >
          {title}
        </Typography>
        {subtitle && (
          <Typography
            variant="body2"
            sx={{ color: quietColor, lineHeight: 1.5, ...clampLines(3) }}
          >
            {subtitle}
          </Typography>
        )}
      </CardActionArea>
    </Card>
  );
};

/** The author's latest other public essays and episodes, as small cards. */
export const MoreFromAuthor = ({
  name,
  excludeIdentifier,
}: MoreFromAuthorProps) => {
  const navigate = useNavigate();
  const items = useMoreFromAuthor(name, excludeIdentifier);

  if (items && items.length === 0) return null;

  return (
    <Box component="section" aria-label={`More from ${name}`} sx={{ mt: 5 }}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: 2,
          mb: 2,
        }}
      >
        <Typography variant="h6" fontWeight={700} sx={{ minWidth: 0 }}>
          More from {name}
        </Typography>
        <Button
          size="small"
          onClick={() => navigate(`/author/${encodeURIComponent(name)}`)}
          sx={{ textTransform: 'none', fontWeight: 600, flexShrink: 0 }}
        >
          See all
        </Button>
      </Box>
      <Box sx={gridSx}>
        {items
          ? items.map((item) => (
              <PublicationCard key={item.identifier} item={item} />
            ))
          : [0, 1, 2].map((i) => (
              <Skeleton
                key={i}
                variant="rounded"
                height={128}
                sx={{ borderRadius: 3 }}
              />
            ))}
      </Box>
    </Box>
  );
};
