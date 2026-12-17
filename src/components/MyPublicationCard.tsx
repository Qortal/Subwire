import { memo, useState } from 'react';
import { styled } from '@mui/material/styles';
import {
  Typography,
  Box,
  Card,
  CardContent,
  CardMedia,
  IconButton,
  Menu,
  MenuItem,
  Chip,
} from '@mui/material';
import {
  Edit as EditIcon,
  Delete as DeleteIcon,
  MoreVert as MoreVertIcon,
  Lock as LockIcon,
} from '@mui/icons-material';
import { usePublish, type QortalMetadata } from 'qapp-core';
import { formatDistanceToNow } from 'date-fns';
import { SERVICE_DOCUMENT } from '../constants/qdn';
import { useDecryptArticle } from '../hooks/useDecryptArticle';
import type { Article } from '../utils/articleQdn';

const StyledCard = styled(Card)(({ theme }) => ({
  height: '100%',
  display: 'flex',
  flexDirection: 'column',
  position: 'relative',
  transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
  border: `1px solid ${theme.palette.divider}`,
  '&:hover': {
    transform: 'translateY(-4px)',
    boxShadow:
      theme.palette.mode === 'light'
        ? '0 8px 16px rgba(0, 0, 0, 0.1)'
        : '0 8px 16px rgba(0, 0, 0, 0.5)',
    borderColor: theme.palette.primary.main,
  },
}));

type CardArticleData = Partial<Article> & { tags?: string[] };

export interface PublicationToDelete {
  metadata: QortalMetadata;
  // Raw article JSON as published (still encrypted for group posts)
  data?: Article;
  title: string;
  type?: 'essay' | 'episode';
}

interface MyPublicationCardProps {
  article: QortalMetadata;
  onOpen: (article: QortalMetadata) => void;
  onEdit: (article: QortalMetadata) => void;
  onDelete: (publication: PublicationToDelete) => void;
}

const toImageUrl = (src: unknown) =>
  typeof src === 'string' && src
    ? src.startsWith('data:')
      ? src
      : `data:image/webp;base64,${src}`
    : undefined;

export const MyPublicationCard = memo(function MyPublicationCard({
  article,
  onOpen,
  onEdit,
  onDelete,
}: MyPublicationCardProps) {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);

  const { resource } = usePublish(2, 'JSON', {
    service: SERVICE_DOCUMENT,
    name: article.name,
    identifier: article.identifier,
  });

  const articleData = resource?.data as CardArticleData | undefined;
  const isPrivate = !!(articleData?.groupId && articleData?.encryptedContent);
  const { decryptedContent } = useDecryptArticle(articleData ?? null);

  const title =
    decryptedContent?.title ||
    articleData?.title ||
    (isPrivate ? 'Subscription Content' : 'Untitled');
  const subtitle = decryptedContent?.subtitle || articleData?.subtitle;
  const coverImageUrl = toImageUrl(
    decryptedContent?.coverImage?.src || articleData?.coverImage?.src
  );
  const tags = decryptedContent?.tags || articleData?.tags;

  // The list is sorted by publish date, so show that date
  const timeAgo = article.created
    ? formatDistanceToNow(article.created, { addSuffix: true })
    : '';

  const handleMenuOpen = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    event.preventDefault();
    setAnchorEl(event.currentTarget);
  };

  const handleMenuClose = () => {
    setAnchorEl(null);
  };

  const handleEdit = () => {
    handleMenuClose();
    onEdit(article);
  };

  const handleDelete = () => {
    handleMenuClose();
    onDelete({
      metadata: article,
      data: articleData as Article | undefined,
      title: articleData ? title : '',
      type: articleData?.type,
    });
  };

  return (
    <StyledCard>
      {coverImageUrl && (
        <CardMedia
          component="img"
          height="200"
          image={coverImageUrl}
          alt={title || 'Article cover'}
          sx={{ cursor: 'pointer' }}
          onClick={() => onOpen(article)}
        />
      )}
      <CardContent sx={{ flexGrow: 1, position: 'relative' }}>
        <Box
          sx={{
            position: 'absolute',
            top: 8,
            right: 8,
          }}
        >
          <IconButton
            size="small"
            onClick={handleMenuOpen}
            aria-label="Publication options"
          >
            <MoreVertIcon />
          </IconButton>

          <Menu
            anchorEl={anchorEl}
            open={Boolean(anchorEl)}
            onClose={handleMenuClose}
          >
            <MenuItem onClick={handleEdit}>
              <EditIcon sx={{ mr: 1 }} fontSize="small" />
              Edit
            </MenuItem>
            <MenuItem onClick={handleDelete} sx={{ color: 'error.main' }}>
              <DeleteIcon sx={{ mr: 1 }} fontSize="small" />
              Delete
            </MenuItem>
          </Menu>
        </Box>

        <Box sx={{ cursor: 'pointer' }} onClick={() => onOpen(article)}>
          {(articleData?.type || isPrivate) && (
            <Box sx={{ display: 'flex', gap: 0.5, mb: 1, pr: 5 }}>
              {articleData?.type && (
                <Chip
                  label={articleData.type === 'episode' ? 'Episode' : 'Essay'}
                  size="small"
                  variant="outlined"
                />
              )}
              {isPrivate && (
                <Chip
                  icon={<LockIcon />}
                  label="Private"
                  size="small"
                  variant="outlined"
                  color="warning"
                />
              )}
            </Box>
          )}

          <Typography
            variant="h6"
            fontWeight={600}
            gutterBottom
            sx={{
              pr: articleData?.type || isPrivate ? 0 : 5,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
            }}
          >
            {title}
          </Typography>

          {subtitle && (
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{
                mb: 2,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
              }}
            >
              {subtitle}
            </Typography>
          )}

          <Typography variant="caption" color="text.secondary">
            {timeAgo}
          </Typography>
        </Box>

        {tags && tags.length > 0 && (
          <Box sx={{ display: 'flex', gap: 0.5, mt: 2, flexWrap: 'wrap' }}>
            {tags.slice(0, 3).map((tag, index) => (
              <Chip key={index} label={tag} size="small" variant="outlined" />
            ))}
          </Box>
        )}
      </CardContent>
    </StyledCard>
  );
});
