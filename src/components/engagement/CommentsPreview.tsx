import { Box, Chip, Link, Skeleton, Typography } from '@mui/material';
import {
  ArrowForward,
  AttachFile,
  ChatBubbleOutline as CommentIcon,
} from '@mui/icons-material';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import { formatDistanceToNowStrict } from 'date-fns';
import { useGlobal } from 'qapp-core';
import { COMMENTS_APP, lowerName } from '../../utils/tqc1';
import { commentPieces } from '../../utils/commentText';
import { articlePath } from '../../utils/articlePath';
import {
  useCommentPreview,
  type PreviewArticle,
  type PreviewComment,
} from '../../hooks/useCommentPreview';
import { avatarUrl } from '../../utils/avatarUrl';
import { LazyAvatar } from '../LazyAvatar';
import { PreviewHeading } from './EngagementPreview';
import { NamePills } from './NamePills';

// People named before the rest are summed up as "and N more".
const MAX_PEOPLE = 5;

const tagSx = {
  height: 18,
  fontSize: '0.6875rem',
  '& .MuiChip-label': { px: 0.75 },
} as const;

// Read by screen readers only.
const readerOnlySx = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
} as const;

/** A comment as one line of plain text: mentions as @Name, spaces collapsed. */
function plainText(text: string) {
  return commentPieces(text)
    .map((piece) =>
      'mention' in piece
        ? `@${piece.mention}`
        : 'link' in piece
          ? piece.link
          : piece.text
    )
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

function PreviewItem({
  item,
  article,
  from,
}: {
  item: PreviewComment;
  article: PreviewArticle;
  from: string;
}) {
  const { node, replies, pinned, parentName, textCut } = item;
  // Labelled as the article page labels it: the app it was written in, when
  // that isn't SubWire.
  const otherApp =
    node.app && node.app.trim().toLowerCase() !== COMMENTS_APP.toLowerCase()
      ? node.app.trim()
      : null;
  const isAuthor = lowerName(node.name) === lowerName(article.name);
  const text = plainText(node.text ?? '');
  const created = node.created || Date.now();
  // Without text, the comment's line already says it shared an attachment.
  const attachment = node.hasMedia && !!text;

  return (
    <Box
      component="li"
      sx={{
        display: 'flex',
        gap: 1.25,
        py: 1,
        '&:first-of-type': { pt: 0 },
        '& + li': { borderTop: 1, borderColor: 'divider' },
      }}
    >
      <LazyAvatar
        src={avatarUrl(node.name)}
        alt=""
        aria-hidden
        sx={{ width: 28, height: 28, fontSize: 13, mt: 0.25 }}
      >
        {node.name.charAt(0).toUpperCase()}
      </LazyAvatar>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            columnGap: 0.75,
            rowGap: 0.25,
            minWidth: 0,
          }}
        >
          <Link
            component={RouterLink}
            to={`/author/${encodeURIComponent(node.name)}`}
            underline="hover"
            sx={{
              maxWidth: '100%',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              color: 'text.primary',
              fontSize: '0.8125rem',
              fontWeight: 600,
              lineHeight: 1.4,
            }}
          >
            {node.name}
          </Link>
          {/* In the article page's order */}
          {isAuthor && (
            <Chip label="Author" size="small" color="primary" sx={tagSx} />
          )}
          <Typography
            component="time"
            dateTime={new Date(created).toISOString()}
            title={new Date(created).toLocaleString()}
            variant="caption"
            color="text.secondary"
            sx={{ lineHeight: 1.4 }}
          >
            {formatDistanceToNowStrict(created, { addSuffix: true })}
            {node.updated ? ' · edited' : ''}
          </Typography>
          {pinned && (
            <Chip
              label="Pinned"
              size="small"
              color="secondary"
              variant="outlined"
              sx={tagSx}
            />
          )}
          {otherApp && (
            <Chip label={otherApp} size="small" variant="outlined" sx={tagSx} />
          )}
        </Box>
        {parentName && (
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{
              display: 'block',
              mt: 0.25,
              lineHeight: 1.4,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            <span aria-hidden="true">↳ </span>
            <Box component="span" sx={readerOnlySx}>
              In reply to{' '}
            </Box>
            {parentName}
          </Typography>
        )}
        <Link
          component={RouterLink}
          to={`${articlePath(article.name, article.identifier)}?comment=${node.C}`}
          state={{ from }}
          underline="none"
          sx={{
            display: '-webkit-box',
            WebkitLineClamp: 3,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
            mt: 0.25,
            color: 'text.primary',
            fontSize: '0.8125rem',
            lineHeight: 1.45,
            overflowWrap: 'anywhere',
            borderRadius: 0.5,
            '&:hover': { color: 'primary.main' },
            '&:focus-visible': {
              outline: '2px solid',
              outlineColor: 'primary.main',
              outlineOffset: 1,
            },
          }}
        >
          {text ? (
            // The description holds only the start of a long comment.
            `${text}${textCut ? '…' : ''}`
          ) : (
            <Box
              component="span"
              sx={{ fontStyle: 'italic', color: 'text.secondary' }}
            >
              {node.hasMedia ? 'Shared an attachment' : 'Read this comment'}
            </Box>
          )}
        </Link>
        {(attachment || replies > 0) && (
          <Typography
            variant="caption"
            color="text.secondary"
            component="div"
            sx={{
              display: 'flex',
              alignItems: 'center',
              columnGap: 0.5,
              mt: 0.25,
            }}
          >
            {attachment && (
              <Box
                component="span"
                sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25 }}
              >
                <AttachFile aria-hidden sx={{ fontSize: 13 }} />
                Attachment
              </Box>
            )}
            {attachment && replies > 0 && <span aria-hidden="true">·</span>}
            {replies > 0 && (
              <span>
                {replies} {replies === 1 ? 'reply' : 'replies'}
              </span>
            )}
          </Typography>
        )}
      </Box>
    </Box>
  );
}

interface CommentsPreviewProps {
  article: PreviewArticle;
  /** The card's count, shown until the thread has been read. */
  count: number;
  titleId: string;
}

/**
 * How many people commented on an article and its newest comments, as plain
 * text, with a link to all of them on the article page.
 */
export function CommentsPreview({
  article,
  count: cardCount,
  titleId,
}: CommentsPreviewProps) {
  const location = useLocation();
  const { auth } = useGlobal();
  const { status, count, people, comments } = useCommentPreview(article);
  const total = status === 'ready' ? count : cardCount;
  // The reader comes first, as "You", as in the likes preview.
  const me = auth?.name ? lowerName(auth.name) : null;
  const you = me
    ? (people.find((name) => lowerName(name) === me) ?? null)
    : null;
  const names = you ? [you, ...people.filter((name) => name !== you)] : people;
  // Listed when the comments shown don't already name all of them.
  const shownNames = new Set(comments.map(({ node }) => lowerName(node.name)));
  const listPeople = people.some((name) => !shownNames.has(lowerName(name)));

  return (
    <>
      <PreviewHeading
        id={titleId}
        icon={<CommentIcon />}
        detail={
          status === 'ready' && total > 1 && people.length > 0
            ? `· ${people.length} ${people.length === 1 ? 'person' : 'people'}`
            : undefined
        }
      >
        {total === 0
          ? 'Comments'
          : `${total} ${total === 1 ? 'comment' : 'comments'}`}
      </PreviewHeading>

      {status === 'ready' && listPeople && (
        <Box sx={{ mb: 1.5 }}>
          <NamePills
            names={names}
            max={MAX_PEOPLE}
            you={you}
            label="People who commented"
          />
        </Box>
      )}

      {status === 'loading' && (
        <Box aria-busy="true">
          {[0, 1].map((row) => (
            <Box key={row} sx={{ display: 'flex', gap: 1.25, pb: 1 }}>
              <Skeleton variant="circular" width={28} height={28} />
              <Box sx={{ flex: 1 }}>
                <Skeleton width="45%" height={18} />
                <Skeleton width="90%" height={18} />
              </Box>
            </Box>
          ))}
        </Box>
      )}

      {status === 'error' && (
        <Typography variant="body2" color="text.secondary">
          Comments could not be loaded.
        </Typography>
      )}

      {status === 'ready' &&
        (comments.length > 0 ? (
          <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none' }}>
            {comments.map((item) => (
              <PreviewItem
                // Another name can publish under the same identifier.
                key={`${item.node.name}\n${item.node.identifier}`}
                item={item}
                article={article}
                from={location.pathname}
              />
            ))}
          </Box>
        ) : (
          <Typography variant="body2" color="text.secondary">
            {total === 0
              ? 'No comments yet.'
              : `Open the article to read ${total === 1 ? 'it' : 'them'}.`}
          </Typography>
        ))}

      {total > 0 && (
        <Box sx={{ mt: 1, pt: 1, borderTop: 1, borderColor: 'divider' }}>
          <Link
            component={RouterLink}
            to={articlePath(article.name, article.identifier)}
            state={{ from: location.pathname, scrollTo: 'comments' }}
            underline="hover"
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.5,
              fontSize: '0.8125rem',
              fontWeight: 600,
              borderRadius: 0.5,
              '&:focus-visible': {
                outline: '2px solid',
                outlineColor: 'primary.main',
                outlineOffset: 2,
              },
            }}
          >
            {total === 1 ? 'Read the comment' : `Read all ${total} comments`}
            <ArrowForward sx={{ fontSize: 14 }} />
          </Link>
        </Box>
      )}
    </>
  );
}
