import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Avatar,
  Box,
  Button,
  IconButton,
  List,
  ListItemAvatar,
  ListItemButton,
  ListItemText,
  Paper,
  TextField,
  Typography,
} from '@mui/material';
import {
  Close as CloseIcon,
  VolunteerActivism as TipIcon,
} from '@mui/icons-material';
import { useGlobal } from 'qapp-core';
import { bodyGoesOnChain, buildBody } from '../../utils/tqc1';
import { mentionText } from '../../utils/commentText';

declare const qortalRequest: (params: {
  action: string;
  query?: string;
  prefix?: boolean;
  limit?: number;
}) => Promise<unknown>;

const MAX_LENGTH = 4000;
const MAX_SUGGESTIONS = 6;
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

/** The `@word` being typed just before the caret, if any. */
function mentionAt(text: string, caret: number) {
  const before = text.slice(0, caret);
  const match = /(^|\s)@(\{[^}\n]*|[^\s@{}]*)$/.exec(before);
  if (!match) return null;
  const start = match.index + match[1].length;
  return { start, query: match[2].replace(/^\{/, '') };
}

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
  const [mention, setMention] = useState<{
    start: number;
    query: string;
  } | null>(null);
  const [searched, setSearched] = useState<string[]>([]);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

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

  // Names from Core, from two typed characters on.
  const query = mention?.query ?? '';
  useEffect(() => {
    if (query.length < 2) {
      setSearched([]);
      return;
    }
    let alive = true;
    const timer = setTimeout(() => {
      qortalRequest({
        action: 'SEARCH_NAMES',
        query,
        prefix: true,
        limit: 5,
      })
        .then((result) => {
          if (!alive || !Array.isArray(result)) return;
          setSearched(
            result
              .map((r) => (r as { name?: unknown })?.name)
              .filter((n): n is string => typeof n === 'string')
          );
        })
        .catch(() => {});
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query]);

  const suggestions = useMemo(() => {
    if (!mention) return [];
    const q = mention.query.toLowerCase();
    const out: string[] = [];
    const seen = new Set<string>();
    for (const name of [...knownNames, ...searched]) {
      const key = name.toLowerCase();
      if (seen.has(key) || !key.startsWith(q)) continue;
      seen.add(key);
      out.push(name);
      if (out.length >= MAX_SUGGESTIONS) break;
    }
    return out;
  }, [mention, knownNames, searched]);

  const updateMention = (value: string, caret: number | null) => {
    const found = caret === null ? null : mentionAt(value, caret);
    setMention(found);
    setActive(0);
  };

  const pick = (name: string) => {
    const input = inputRef.current;
    if (!mention || !input) return;
    const caret = input.selectionStart ?? text.length;
    const inserted = `${mentionText(name)} `;
    const next = text.slice(0, mention.start) + inserted + text.slice(caret);
    setText(next.slice(0, MAX_LENGTH));
    setMention(null);
    const at = mention.start + inserted.length;
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(at, at);
    });
  };

  const submit = async () => {
    const copy = text;
    if (!copy.trim() || !myName) return;
    setText('');
    setMention(null);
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
    setMention(null);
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

  const showSuggestions = suggestions.length > 0;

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
          updateMention(value, e.target.selectionStart);
        }}
        onSelect={(e) => {
          const input = e.target as HTMLTextAreaElement;
          updateMention(input.value, input.selectionStart);
        }}
        onBlur={() => setTimeout(() => setMention(null), 150)}
        onKeyDown={(e) => {
          if (showSuggestions) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const step = e.key === 'ArrowDown' ? 1 : -1;
              setActive(
                (i) => (i + step + suggestions.length) % suggestions.length
              );
              return;
            }
            if (e.key === 'Enter' || e.key === 'Tab') {
              e.preventDefault();
              pick(suggestions[active] ?? suggestions[0]);
              return;
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              setMention(null);
              return;
            }
          }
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
      {showSuggestions && (
        <Paper
          elevation={6}
          sx={{
            position: 'absolute',
            left: 0,
            right: 0,
            zIndex: 10,
            mt: 0.5,
            maxWidth: 360,
          }}
        >
          <List dense disablePadding>
            {suggestions.map((name, i) => (
              <ListItemButton
                key={name}
                selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(name);
                }}
              >
                <ListItemAvatar sx={{ minWidth: 36 }}>
                  <Avatar
                    src={`/arbitrary/THUMBNAIL/${encodeURIComponent(name)}/qortal_avatar?async=true`}
                    sx={{ width: 24, height: 24, fontSize: 12 }}
                  >
                    {name.charAt(0).toUpperCase()}
                  </Avatar>
                </ListItemAvatar>
                <ListItemText primary={name} />
              </ListItemButton>
            ))}
          </List>
        </Paper>
      )}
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
