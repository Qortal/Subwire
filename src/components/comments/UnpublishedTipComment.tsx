import { useState } from 'react';
import { alpha, useTheme } from '@mui/material/styles';
import {
  Avatar,
  Box,
  Button,
  CircularProgress,
  Typography,
} from '@mui/material';
import { showError, showSuccess, useGlobal } from 'qapp-core';
import {
  getOwnTips,
  retryTipRecord,
  tipHashFn,
  tipRecordErrorMessage,
  type OwnTip,
} from '../../utils/tipQdn';
import { focusComment } from '../../utils/scrollToComments';
import { CommentText } from './CommentText';
import { TipBadge } from './TipBadge';

/**
 * Your paid tip's comment that Hub didn't publish (declined, failed, or the
 * app closed): shown to you only, with a button that publishes it as it was,
 * without paying again. Kept for a day.
 */
export function UnpublishedTipComment({
  tip,
  glowing = false,
}: {
  tip: OwnTip;
  /** Just brought into view: glow for a moment. */
  glowing?: boolean;
}) {
  const theme = useTheme();
  const { identifierOperations } = useGlobal();
  const [busy, setBusy] = useState(false);
  const comment = tip.tipComment;
  if (!comment) return null;
  const sending = busy || tip.status === 'recording';

  const publish = async () => {
    if (!identifierOperations || sending) return;
    setBusy(true);
    try {
      await retryTipRecord(tip, tipHashFn(identifierOperations));
      showSuccess('Your comment is published with your tip.');
      // This row goes: focus follows the comment into the thread.
      focusComment(comment.C);
    } catch (error) {
      showError(tipRecordErrorMessage(error));
      // The comment went out even so (its record or its subject record
      // didn't): this row goes all the same, so focus follows the comment.
      const now = getOwnTips(tip.article).find((item) => item.key === tip.key);
      if (now?.tipComment?.published) focusComment(comment.C);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box
      id={`comment-${comment.C}`}
      sx={{
        py: 1,
        px: 1,
        mx: -1,
        mb: 1,
        borderRadius: 2,
        bgcolor: alpha(theme.palette.primary.main, 0.12),
        border: 1,
        borderStyle: 'dashed',
        borderColor: alpha(theme.palette.primary.main, 0.5),
        '@keyframes tipCommentGlow': {
          from: { backgroundColor: alpha(theme.palette.primary.main, 0.32) },
          to: { backgroundColor: alpha(theme.palette.primary.main, 0.12) },
        },
        ...(glowing ? { animation: 'tipCommentGlow 2s ease-out' } : {}),
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Avatar
          src={`/arbitrary/THUMBNAIL/${encodeURIComponent(tip.name)}/qortal_avatar?async=true`}
          alt={tip.name}
          sx={{ width: 32, height: 32, fontSize: 14 }}
        >
          {tip.name.charAt(0).toUpperCase()}
        </Avatar>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            columnGap: 0.75,
            rowGap: 0.25,
          }}
        >
          <Typography sx={{ fontWeight: 600, fontSize: '0.9rem' }}>
            {tip.name}
          </Typography>
          <TipBadge amount={tip.amount} state="own" />
        </Box>
      </Box>
      <Box sx={{ pl: { xs: 0, sm: 5 }, mt: 0.75 }}>
        <CommentText text={comment.text} author={tip.name} />
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 1,
            mt: 1,
          }}
        >
          <Typography role="status" variant="body2" color="text.secondary">
            {sending
              ? 'Publishing your comment…'
              : "Your tip was sent. Your comment isn't published yet."}
          </Typography>
          {/* Kept while it publishes, so keyboard focus stays on it. */}
          <Button
            size="small"
            variant="outlined"
            onClick={publish}
            // Not disabled: a disabled button would drop keyboard focus.
            aria-disabled={sending}
            startIcon={
              sending ? <CircularProgress size={14} color="inherit" /> : null
            }
            sx={{ textTransform: 'none' }}
          >
            {sending ? 'Publishing…' : 'Publish'}
          </Button>
        </Box>
      </Box>
    </Box>
  );
}
