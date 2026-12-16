import {
  Box,
  Button,
  Card,
  CardActionArea,
  Skeleton,
  Typography,
} from '@mui/material';
import { useLocation, useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import {
  AuthorPublication,
  useMoreFromAuthor,
} from '../../hooks/useMoreFromAuthor';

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
  const title = item.metadata?.title?.trim() || 'Untitled';
  const subtitle = item.metadata?.description?.trim();

  return (
    <Card variant="outlined" sx={{ borderRadius: 3, height: '100%' }}>
      <CardActionArea
        onClick={() =>
          navigate(`/publication/${item.name}/${item.identifier}`, {
            state: { from: location.pathname },
          })
        }
        sx={{
          height: '100%',
          p: 2,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'stretch',
          justifyContent: 'flex-start',
          gap: 0.75,
        }}
      >
        <Typography variant="caption" color="text.secondary">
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
            color="text.secondary"
            sx={{ lineHeight: 1.5, ...clampLines(3) }}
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
          onClick={() => navigate(`/author/${name}`)}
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
