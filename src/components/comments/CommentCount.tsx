import { Box } from '@mui/material';
import { ChatBubbleOutline } from '@mui/icons-material';
import { useLocation, useNavigate } from 'react-router-dom';
import { useCommentCount } from '../../hooks/useCommentCount';
import type { CountedArticle } from '../../utils/tqc1Counts';

/**
 * " · 💬 n" after a card's time, when the article has comments. Cards
 * mounted together share one search. Nothing for group articles (pass null)
 * or no comments, so the card never shifts.
 */
export function CommentCount({ article }: { article: CountedArticle | null }) {
  const navigate = useNavigate();
  const location = useLocation();
  const count = useCommentCount(article);
  if (!article || !count) return null;
  return (
    <Box
      component="span"
      role="link"
      tabIndex={0}
      aria-label={`${count} ${count === 1 ? 'comment' : 'comments'}`}
      onClick={(e) => {
        e.stopPropagation();
        navigate(`/publication/${article.name}/${article.identifier}`, {
          state: { from: location.pathname, scrollTo: 'comments' },
        });
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.stopPropagation();
          navigate(`/publication/${article.name}/${article.identifier}`, {
            state: { from: location.pathname, scrollTo: 'comments' },
          });
        }
      }}
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.25,
        cursor: 'pointer',
        '&:hover': { color: 'primary.main' },
      }}
    >
      <Box component="span" sx={{ mx: 0.5 }}>
        ·
      </Box>
      <ChatBubbleOutline sx={{ fontSize: 14 }} />
      {count}
    </Box>
  );
}
