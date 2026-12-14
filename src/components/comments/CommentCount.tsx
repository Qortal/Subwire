import { Box } from '@mui/material';
import { ChatBubbleOutline } from '@mui/icons-material';
import { useLocation, useNavigate } from 'react-router-dom';
import { useCommentCount } from '../../hooks/useCommentCount';
import { warmThreadKey } from '../../hooks/useCommentPreview';
import type { CountedArticle } from '../../utils/tqc1Counts';
import { articlePath } from '../../utils/articlePath';
import { EngagementPreview } from '../engagement/EngagementPreview';
import { CommentsPreview } from '../engagement/CommentsPreview';

/**
 * " · 💬 n" after a card's time, when the article has comments. Cards
 * mounted together share one search. Nothing for group articles (pass null)
 * or no comments, so the card never shifts. Hovering it (or a tap, or Enter)
 * shows who commented and the newest comments; a click opens the article at
 * its comments.
 */
export function CommentCount({ article }: { article: CountedArticle | null }) {
  const navigate = useNavigate();
  const location = useLocation();
  const count = useCommentCount(article);
  if (!article || !count) return null;
  return (
    // The "·" wraps to the next line with the count.
    <Box
      component="span"
      sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
    >
      <span aria-hidden="true">·</span>
      <EngagementPreview
        label={`${count} ${count === 1 ? 'comment' : 'comments'}, show who commented`}
        width={320}
        onWarm={() => warmThreadKey(article)}
        onMouseClick={() =>
          navigate(articlePath(article.name, article.identifier), {
            state: { from: location.pathname, scrollTo: 'comments' },
          })
        }
        renderContent={(titleId) => (
          <CommentsPreview article={article} count={count} titleId={titleId} />
        )}
      >
        <ChatBubbleOutline sx={{ fontSize: 14 }} />
        {count}
      </EngagementPreview>
    </Box>
  );
}
