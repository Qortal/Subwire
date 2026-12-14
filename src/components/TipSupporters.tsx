import { useId, useRef, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  AvatarGroup,
  Box,
  Button,
  ButtonBase,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  List,
  ListItem,
  ListItemAvatar,
  ListItemButton,
  ListItemText,
  Typography,
} from '@mui/material';
import { ChatBubbleOutline } from '@mui/icons-material';
import { useGlobal, showError, showSuccess } from 'qapp-core';
import { formatDistanceToNowStrict } from 'date-fns';
import { LazyAvatar } from './LazyAvatar';
import { avatarUrl } from '../utils/avatarUrl';
import { useArticleTips } from '../hooks/useArticleTips';
import {
  formatQort,
  getOwnTips,
  onlySubjectWaits,
  retryTipRecord,
  tipHashFn,
  tipRecordErrorMessage,
  type OwnTip,
  type Tipper,
} from '../utils/tipQdn';
import { focusComment } from '../utils/scrollToComments';
import { possessive } from '../utils/possessive';

const MAX_AVATARS = 7;

const pendingAvatarSx = {
  opacity: 0.6,
  outline: '2px dashed',
  outlineColor: 'primary.main',
  outlineOffset: '-2px',
};

/** What a retry publishes: a comment, a record, or only subject records. */
type RetryKind = 'comment' | 'record' | 'subject';

const retryKind = (tips: OwnTip[]): RetryKind =>
  tips.some((tip) => tip.tipComment && !tip.tipComment.published)
    ? 'comment'
    : tips.every(onlySubjectWaits)
      ? 'subject'
      : 'record';

const RETRY_LABEL: Record<RetryKind, string> = {
  comment: 'Publish my comment',
  record: 'Show my tip on this article',
  subject: 'Finish publishing my comment',
};

const RETRY_DONE: Record<RetryKind, string> = {
  comment: 'Your comment is published with your tip.',
  record: 'Thanks! Your tip now shows on this article.',
  subject: 'Your comment is fully published.',
};

const supporterLabel = (count: number) =>
  `${count} ${count === 1 ? 'supporter' : 'supporters'}`;

const tipperDetail = (
  tipper: Tipper,
  state: 'recording' | 'unrecorded' | null
) => {
  if (tipper.pending) {
    if (state === 'recording') return 'Just sent · publishing…';
    if (state === 'unrecorded') return 'Just sent · not shown to others yet';
    return 'Just sent · shows to others shortly';
  }
  const when = tipper.latest
    ? formatDistanceToNowStrict(tipper.latest, { addSuffix: true })
    : '';
  const tips = tipper.count > 1 ? `${tipper.count} tips` : '';
  return [tips, when].filter(Boolean).join(' · ');
};

interface TipSupportersProps {
  /** The article's identifier. */
  article?: string;
  /** The article's author. */
  author?: string;
  /** Count the tips that came with comments too (public articles). */
  withComments?: boolean;
}

/** Who tipped an article: overlapping avatars and the total, with a list. */
export const TipSupporters = ({
  article,
  author,
  withComments = false,
}: TipSupportersProps) => {
  const { identifierOperations } = useGlobal();
  const { tippers, total, unrecorded, recording } = useArticleTips(
    article,
    author,
    withComments
  );
  const [open, setOpen] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  // What the retry under way publishes, so its label holds while it runs.
  const [retrying, setRetrying] = useState<RetryKind>('record');
  const summaryRef = useRef<HTMLButtonElement>(null);
  // Closed by "View comment": focus moves to the comment instead.
  const [viewing, setViewing] = useState(false);
  const titleId = useId();

  if (!tippers.length) return null;

  const totalText = `${formatQort(total)} QORT`;
  const summary = `${totalText} tipped by ${supporterLabel(tippers.length)}`;
  // Kept while its retry runs (the tips are then "recording"), so the
  // button keeps focus and shows its spinner.
  const canRetry = (unrecorded.length > 0 && !recording) || isRetrying;
  const kind = isRetrying ? retrying : retryKind(unrecorded);
  // Names with a tip others can't see yet: neither its record nor its
  // comment is out (one of them is enough to show it).
  const unseen = new Set(
    unrecorded
      .filter((tip) => !tip.recordPublished && !tip.tipComment?.published)
      .map((tip) => tip.name.toLowerCase())
  );

  const handleRetry = async () => {
    if (!identifierOperations || isRetrying) return;
    const retryingKind = retryKind(unrecorded);
    // What the label says, nothing more: a tip that lacks only its subject
    // record waits for its own "Finish publishing my comment".
    const tips =
      retryingKind === 'subject'
        ? unrecorded
        : unrecorded.filter((tip) => !onlySubjectWaits(tip));
    const waiting = tips.filter(
      (tip) => tip.tipComment && !tip.tipComment.published
    );
    setRetrying(retryingKind);
    setIsRetrying(true);
    let done = false;
    try {
      const hash = tipHashFn(identifierOperations);
      let subjectError: unknown = null;
      for (const tip of tips) {
        try {
          await retryTipRecord(tip, hash);
        } catch (error) {
          // Its record and comment went out and only the subject record
          // failed: that doesn't hold up the other tips.
          const now = getOwnTips(tip.article).find(
            (item) => item.key === tip.key
          );
          if (retryingKind === 'subject' || !now || !onlySubjectWaits(now)) {
            throw error;
          }
          subjectError ??= error;
        }
      }
      if (subjectError) throw subjectError;
      done = true;
      showSuccess(RETRY_DONE[retryingKind]);
    } catch (error) {
      showError(tipRecordErrorMessage(error));
    } finally {
      setIsRetrying(false);
    }
    // The button goes once it is done (or soon after, when the tips left
    // out are settled by the thread): focus moves on, not to the page.
    if (done && !open) {
      const C = waiting[0]?.tipComment?.C;
      if (C) focusComment(C);
      else summaryRef.current?.focus();
    }
  };

  const retryButton = canRetry ? (
    <Button
      size="small"
      onClick={handleRetry}
      // Not disabled: a disabled button would drop keyboard focus.
      aria-disabled={isRetrying}
      startIcon={
        isRetrying ? <CircularProgress size={14} color="inherit" /> : null
      }
      sx={{ textTransform: 'none' }}
    >
      {RETRY_LABEL[kind]}
    </Button>
  ) : null;

  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 0.5,
        ml: { sm: 'auto' },
      }}
    >
      <ButtonBase
        ref={summaryRef}
        onClick={() => {
          setViewing(false);
          setOpen(true);
        }}
        aria-label={`${summary}. Show who tipped.`}
        aria-haspopup="dialog"
        sx={{
          gap: 1.25,
          py: 0.5,
          pl: 0.5,
          pr: 1.5,
          borderRadius: 999,
          textAlign: 'left',
          transition: 'background-color 0.2s ease',
          '&:hover': { bgcolor: 'action.hover' },
          '&.Mui-focusVisible': {
            outline: '2px solid',
            outlineColor: 'primary.main',
            outlineOffset: 2,
          },
        }}
      >
        <AvatarGroup
          max={MAX_AVATARS}
          sx={{
            '& .MuiAvatar-root': {
              width: 30,
              height: 30,
              fontSize: '0.8rem',
              fontWeight: 600,
            },
          }}
        >
          {tippers.map((tipper) => (
            <LazyAvatar
              key={tipper.name}
              alt=""
              src={avatarUrl(tipper.name)}
              sx={tipper.pending ? pendingAvatarSx : undefined}
            >
              {tipper.name.charAt(0).toUpperCase()}
            </LazyAvatar>
          ))}
        </AvatarGroup>
        <Box aria-hidden>
          <Typography
            variant="body2"
            component="div"
            sx={{ fontWeight: 700, lineHeight: 1.25 }}
          >
            {totalText}
          </Typography>
          <Typography
            variant="caption"
            component="div"
            color="text.secondary"
            sx={{ lineHeight: 1.25 }}
          >
            tipped by {supporterLabel(tippers.length)}
          </Typography>
        </Box>
      </ButtonBase>
      {retryButton}

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        disableRestoreFocus={viewing}
        maxWidth="xs"
        fullWidth
        aria-labelledby={titleId}
      >
        <DialogTitle id={titleId} sx={{ pb: 0.5 }}>
          Tips for this article
        </DialogTitle>
        <DialogContent sx={{ px: 1.5, pb: 1 }}>
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ px: 1.5, mb: 1 }}
          >
            {summary}
          </Typography>
          <List dense disablePadding>
            {tippers.map((tipper) => (
              <ListItem
                key={tipper.name}
                disablePadding
                sx={{ display: 'block' }}
              >
                <ListItemButton
                  component={RouterLink}
                  to={`/author/${encodeURIComponent(tipper.name)}`}
                  onClick={() => setOpen(false)}
                  sx={{ borderRadius: 2 }}
                >
                  <ListItemAvatar sx={{ minWidth: 48 }}>
                    <LazyAvatar
                      alt=""
                      src={avatarUrl(tipper.name)}
                      sx={{
                        width: 36,
                        height: 36,
                        ...(tipper.pending ? pendingAvatarSx : {}),
                      }}
                    >
                      {tipper.name.charAt(0).toUpperCase()}
                    </LazyAvatar>
                  </ListItemAvatar>
                  <ListItemText
                    primary={tipper.name}
                    secondary={tipperDetail(
                      tipper,
                      recording
                        ? 'recording'
                        : unseen.has(tipper.name.toLowerCase())
                          ? 'unrecorded'
                          : null
                    )}
                    slotProps={{
                      primary: { noWrap: true, sx: { fontWeight: 600 } },
                    }}
                  />
                  <Typography
                    variant="body2"
                    sx={{ fontWeight: 700, whiteSpace: 'nowrap', ml: 1 }}
                  >
                    {formatQort(tipper.total)} QORT
                  </Typography>
                </ListItemButton>
                {tipper.comment && (
                  <Button
                    size="small"
                    startIcon={<ChatBubbleOutline />}
                    onClick={() => {
                      // Focus goes to the comment, not back to the row.
                      setViewing(true);
                      setOpen(false);
                      focusComment(tipper.comment!);
                    }}
                    aria-label={`View ${possessive(tipper.name)} comment`}
                    sx={{
                      textTransform: 'none',
                      fontSize: '0.8rem',
                      ml: '59px',
                      mt: -1,
                      mb: 0.5,
                      '& .MuiButton-startIcon': { mr: 0.75 },
                      '& .MuiButton-startIcon svg': { fontSize: 16 },
                    }}
                  >
                    View comment
                  </Button>
                )}
              </ListItem>
            ))}
          </List>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          {retryButton ? <Box sx={{ mr: 'auto' }}>{retryButton}</Box> : null}
          <Button onClick={() => setOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};
