import { useEffect, useRef, useState } from 'react';
import {
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  TextField,
  Typography,
} from '@mui/material';
import { CheckCircle } from '@mui/icons-material';
import { showError, showSuccess, useGlobal, usePublish } from 'qapp-core';
import torqLogo from '../assets/torq.webp';
import {
  TORQ_POST_MAX_CHARS,
  TorqIdentifierOperations,
  appendLinkIfMissing,
  articleThreadSubject,
  buildArticleLink,
  buildTorqPostLink,
  buildTorqShareText,
  publishTorqPost,
} from '../utils/torqShare';

declare const qortalRequest: (params: {
  action: string;
  qortalLink?: string;
}) => Promise<unknown>;

export interface ShareToTorqArticle {
  authorName: string;
  identifier: string;
  title: string;
  type: 'essay' | 'episode';
  /** True when the title is encrypted and must not go into a public post. */
  hideTitle: boolean;
  /** True when replies to the post should join the article's comments. */
  carryConversation: boolean;
}

interface Props {
  open: boolean;
  article: ShareToTorqArticle | null;
  onClose: () => void;
  heading?: string;
  intro?: string;
  secondaryLabel?: string;
  onSecondary?: () => void;
}

type Phase = 'compose' | 'posting' | 'done';

export function ShareToTorqDialog({
  open,
  article,
  onClose,
  heading,
  intro,
  secondaryLabel,
  onSecondary,
}: Props) {
  const { auth, identifierOperations } = useGlobal();
  const { publishMultipleResources } = usePublish();
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<Phase>('compose');
  const [postId, setPostId] = useState<string | null>(null);

  // The latest name, so a post right after signing in uses it.
  const nameRef = useRef<string | null>(auth?.name ?? null);
  // The text last filled in for the user, to tell it from their own edits.
  const defaultTextRef = useRef('');

  // When the name arrives (account details loading, or signing in), the
  // wording changes from the author's to a reader's. Swap in the new text
  // only if the user hasn't edited it.
  useEffect(() => {
    nameRef.current = auth?.name ?? null;
    if (!open || !article) return;
    const previous = defaultTextRef.current;
    const next = buildTorqShareText({
      ...article,
      sharerName: nameRef.current,
    });
    defaultTextRef.current = next;
    setText((current) => (current === previous ? next : current));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth?.name]);

  // The text is filled once each time the dialog opens, so typing isn't
  // overwritten when the account details load.
  useEffect(() => {
    if (!open || !article) return;
    setPhase('compose');
    setPostId(null);
    const filled = buildTorqShareText({
      ...article,
      sharerName: nameRef.current,
    });
    defaultTextRef.current = filled;
    setText(filled);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, article?.identifier]);

  const handleSecondary = onSecondary ?? onClose;

  const handlePost = async () => {
    if (!article || phase === 'posting') return;
    const unedited = text === defaultTextRef.current;
    if (!nameRef.current) {
      try {
        await auth.authenticateUser();
      } catch {
        // Hub shows its own message when sign-in is declined.
      }
    }
    const userName = nameRef.current;
    if (!userName) {
      showError('A Qortal name is needed to post on Torq');
      return;
    }

    // Text the user didn't edit is rebuilt for the name that posts, so a
    // reader who only just signed in isn't shown as the author.
    const body = unedited
      ? buildTorqShareText({ ...article, sharerName: userName })
      : text;
    if (body !== text) {
      defaultTextRef.current = body;
      setText(body);
    }
    const finalText = appendLinkIfMissing(
      body,
      buildArticleLink(article.authorName, article.identifier)
    );
    const subject = article.carryConversation
      ? articleThreadSubject(article.authorName, article.identifier)
      : null;
    const conversation = subject
      ? { subject, publisher: article.authorName }
      : null;

    try {
      setPhase('posting');
      const id = await publishTorqPost({
        text: finalText,
        userName,
        identifierOperations:
          identifierOperations as unknown as TorqIdentifierOperations,
        publishMultipleResources: publishMultipleResources as (
          resources: unknown[]
        ) => Promise<unknown>,
        conversation,
      });
      setPostId(id);
      setPhase('done');
      showSuccess('Posted to Torq');
    } catch (error) {
      console.error('Error posting to Torq:', error);
      showError(
        error instanceof Error && error.message
          ? error.message
          : 'Could not post to Torq. Please try again.'
      );
      setPhase('compose');
    }
  };

  const handleOpenInTorq = () => {
    const userName = nameRef.current;
    if (!userName || !postId) return;
    qortalRequest({
      action: 'OPEN_NEW_TAB',
      qortalLink: buildTorqPostLink(userName, postId),
    }).catch(() => showError('Could not open Torq'));
  };

  const handleDialogClose = () => {
    if (phase === 'posting') return;
    handleSecondary();
  };

  const isPosting = phase === 'posting';

  return (
    <Dialog open={open} onClose={handleDialogClose} maxWidth="sm" fullWidth>
      <DialogTitle>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
          <Box
            component="img"
            src={torqLogo}
            alt="Torq"
            sx={{ width: 28, height: 28, borderRadius: 0.75 }}
          />
          <Typography variant="h6" component="span" fontWeight={700}>
            {heading ?? 'Share on Torq'}
          </Typography>
        </Box>
      </DialogTitle>

      {phase === 'done' ? (
        <>
          <DialogContent>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
              <CheckCircle sx={{ color: 'success.main', fontSize: 32 }} />
              <Typography>
                Posted to Torq. It can take a minute to show in feeds.
              </Typography>
            </Box>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button
              variant="outlined"
              onClick={handleOpenInTorq}
              startIcon={
                <Box
                  component="img"
                  src={torqLogo}
                  alt=""
                  sx={{ width: 18, height: 18, borderRadius: 0.5 }}
                />
              }
            >
              Open in Torq
            </Button>
            <Button variant="contained" onClick={handleSecondary}>
              {secondaryLabel ?? 'Done'}
            </Button>
          </DialogActions>
        </>
      ) : (
        <>
          <DialogContent>
            <DialogContentText sx={{ mb: 2 }}>
              {intro ??
                'Post this to your Torq feed. You can edit the text first.'}
            </DialogContentText>
            <TextField
              fullWidth
              multiline
              minRows={4}
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              disabled={isPosting}
              inputProps={{ maxLength: TORQ_POST_MAX_CHARS }}
              helperText={`${text.length}/${TORQ_POST_MAX_CHARS}`}
            />
            <Typography
              variant="caption"
              color="text.secondary"
              component="p"
              sx={{ mt: 1 }}
            >
              The link shows as a SubWire card on Torq.
              {article?.carryConversation
                ? ' Replies to your post show as comments on this article.'
                : ''}
            </Typography>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={handleSecondary} disabled={isPosting}>
              {secondaryLabel ?? 'Cancel'}
            </Button>
            <Button
              variant="contained"
              onClick={handlePost}
              disabled={!text.trim() || isPosting}
              startIcon={
                isPosting ? (
                  <CircularProgress size={18} color="inherit" />
                ) : undefined
              }
            >
              {isPosting ? 'Posting…' : 'Post to Torq'}
            </Button>
          </DialogActions>
        </>
      )}
    </Dialog>
  );
}
