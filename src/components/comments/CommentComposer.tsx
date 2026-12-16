import { useEffect, useRef, useState } from 'react';
import { Box, Button, IconButton, TextField, Typography } from '@mui/material';
import {
  Close as CloseIcon,
  VolunteerActivism as TipIcon,
} from '@mui/icons-material';
import { useGlobal } from 'qapp-core';
import { bodyGoesOnChain, buildBody } from '../../utils/tqc1';
import { useMentionSuggestions } from '../../hooks/useMentionSuggestions';
import { MentionSuggestions } from './MentionSuggestions';

const MAX_LENGTH = 4000;
const CHAIN_TIP_KEY = 'subwire_tqc1_chain_tip_seen';
const DRAFT_PREFIX = 'subwire_comment_draft_';

const readStorage = (storage: Storage, key: string) => {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
};

const writeStorage = (storage: Storage, key: string, value: string | null) => {
  try {
    if (value) storage.setItem(key, value);
    else storage.removeItem(key);
  } catch {
    // Storage can be off: drafts and tips then last for this visit only.
  }
};

interface CommentComposerProps {
  /** Submits the text; resolves false when it wasn't published. */
  onSubmit: (text: string) => Promise<boolean>;
  /** Names to suggest after '@': the thread's commenters and the author. */
  knownNames: string[];
  /** Thread key: keeps an unsent draft for this visit. Leave out for replies and edits. */
  draftKey?: string | null;
  replyTo?: string | null;
  onCancel?: () => void;
  initialText?: string;
  submitLabel?: string;
  autoFocus?: boolean;
  /** The body that the text would be published as, to size the text by. */
  measureBody?: (text: string) => string;
  /**
   * Offers a tip with the comment: opens the tip dialog with the text, and
   * resolves true when the tip was sent (the box then clears).
   */
  onTip?: (text: string) => Promise<boolean>;
  /** Who the tip goes to, for its label. */
  tipTo?: string;
}

const newBody = (text: string) => buildBody({ text });

export function CommentComposer({
  onSubmit,
  knownNames,
  draftKey,
  replyTo,
  onCancel,
  initialText = '',
  submitLabel = 'Comment',
  autoFocus,
  measureBody = newBody,
  onTip,
  tipTo,
}: CommentComposerProps) {
  const { auth } = useGlobal();
  const myName = auth?.name || '';
  const draftStorageKey = draftKey ? `${DRAFT_PREFIX}${draftKey}` : null;
  const [text, setText] = useState(
    () =>
      (draftStorageKey && readStorage(sessionStorage, draftStorageKey)) ||
      initialText
  );
  const [showTip, setShowTip] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const mentions = useMentionSuggestions({
    text,
    setText,
    maxLength: MAX_LENGTH,
    knownNames,
    inputRef,
  });

  const onChain = !text.trim() || bodyGoesOnChain(measureBody(text));
  const wasOnChain = useRef(onChain);
  useEffect(() => {
    if (wasOnChain.current && !onChain) {
      if (!readStorage(localStorage, CHAIN_TIP_KEY)) {
        setShowTip(true);
        writeStorage(localStorage, CHAIN_TIP_KEY, '1');
      }
    }
    wasOnChain.current = onChain;
  }, [onChain]);

  useEffect(() => {
    if (draftStorageKey) writeStorage(sessionStorage, draftStorageKey, text);
  }, [draftStorageKey, text]);

  const submit = async () => {
    const copy = text;
    if (!copy.trim() || !myName) return;
    setText('');
    mentions.close();
    setShowTip(false);
    if (draftStorageKey) writeStorage(sessionStorage, draftStorageKey, null);
    const ok = await onSubmit(copy);
    if (!ok) {
      // Put it back, unless something new has been typed meanwhile.
      setText((current) => (current ? current : copy));
    }
  };

  const tip = async () => {
    if (!onTip || !myName) return;
    mentions.close();
    const ok = await onTip(text);
    if (ok) {
      setText('');
      setShowTip(false);
      if (draftStorageKey) writeStorage(sessionStorage, draftStorageKey, null);
    }
  };

  if (!myName) {
    return (
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 2,
          p: 2,
          borderRadius: 2,
          border: 1,
          borderColor: 'divider',
        }}
      >
        <Typography variant="body2" color="text.secondary">
          Sign in with your Qortal name to join the conversation.
        </Typography>
        <Button
          variant="outlined"
          size="small"
          sx={{ textTransform: 'none' }}
          onClick={() => {
            Promise.resolve(auth?.authenticateUser?.()).catch(console.error);
          }}
        >
          Sign in
        </Button>
      </Box>
    );
  }

  return (
    <Box sx={{ position: 'relative' }}>
      {replyTo && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 0.5 }}>
          <Typography variant="caption" color="text.secondary">
            Replying to {replyTo}
          </Typography>
          {onCancel && (
            <IconButton
              size="small"
              aria-label="Cancel reply"
              onClick={onCancel}
              sx={{ p: 0.25 }}
            >
              <CloseIcon sx={{ fontSize: 16 }} />
            </IconButton>
          )}
        </Box>
      )}
      <TextField
        fullWidth
        multiline
        minRows={2}
        maxRows={12}
        value={text}
        autoFocus={autoFocus}
        inputRef={inputRef}
        placeholder={replyTo ? `Reply to @${replyTo}…` : 'Share your thoughts…'}
        onChange={(e) => {
          const value = e.target.value.slice(0, MAX_LENGTH);
          setText(value);
          mentions.update(value, e.target.selectionStart);
        }}
        onSelect={(e) => {
          const input = e.target as HTMLTextAreaElement;
          mentions.update(input.value, input.selectionStart);
        }}
        onBlur={() => setTimeout(mentions.close, 150)}
        onKeyDown={(e) => {
          if (mentions.handleKeyDown(e)) return;
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            submit();
          } else if (e.key === 'Escape' && onCancel) {
            onCancel();
          }
        }}
        slotProps={{
          htmlInput: { maxLength: MAX_LENGTH, 'aria-label': 'Comment' },
        }}
        sx={{
          '& .MuiInputBase-input': {
            fontSize: onChain ? '1.25rem' : '1rem',
            lineHeight: 1.5,
            transition: 'font-size 150ms ease',
          },
        }}
      />
      <MentionSuggestions
        suggestions={mentions.suggestions}
        active={mentions.active}
        onPick={mentions.pick}
      />
      {showTip && (
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ display: 'block', mt: 0.5 }}
        >
          Longer comments are saved to QDN instead of the chain.
        </Typography>
      )}
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1, mt: 1 }}>
        {onTip && (
          <Button
            size="small"
            startIcon={<TipIcon />}
            onClick={tip}
            aria-label={tipTo ? `Add a tip for ${tipTo}` : 'Add a tip'}
            sx={{ textTransform: 'none', mr: 'auto', color: 'text.secondary' }}
          >
            Add a tip
          </Button>
        )}
        {onCancel && !replyTo && (
          <Button
            size="small"
            onClick={onCancel}
            sx={{ textTransform: 'none' }}
          >
            Cancel
          </Button>
        )}
        <Button
          variant="contained"
          size="small"
          disabled={!text.trim() || !myName}
          onClick={submit}
          sx={{ textTransform: 'none', fontWeight: 600 }}
        >
          {submitLabel}
        </Button>
      </Box>
    </Box>
  );
}
