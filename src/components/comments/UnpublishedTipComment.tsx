import { useState } from 'react';
import { alpha, useTheme } from '@mui/material/styles';
import { Avatar, Box, Button, Typography } from '@mui/material';
import { showError, showSuccess, useGlobal } from 'qapp-core';
import {
  retryTipRecord,
  tipHashFn,
  tipRecordErrorMessage,
  type OwnTip,
} from '../../utils/tipQdn';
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
    } catch (error) {
      showError(tipRecordErrorMessage(error));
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
          {sending && (
            <Typography variant="caption" color="text.secondary">
              Sending…
            </Typography>
          )}
        </Box>
      </Box>
      <Box sx={{ pl: { xs: 0, sm: 5 }, mt: 0.75 }}>
        <CommentText text={comment.text} author={tip.name} />
        {!sending && (
          <Box
            role="status"
            sx={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 1,
              mt: 1,
            }}
          >
            <Typography variant="body2" color="text.secondary">
              Your tip was sent. Your comment isn&apos;t published yet.
            </Typography>
            <Button
              size="small"
              variant="outlined"
              onClick={publish}
              sx={{ textTransform: 'none' }}
            >
              Publish
            </Button>
          </Box>
        )}
      </Box>
    </Box>
  );
}
