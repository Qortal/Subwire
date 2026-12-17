import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  InputAdornment,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { useGlobal, showError, showSuccess } from 'qapp-core';
import {
  formatQort,
  nameOwner,
  sendResultError,
  signatureFromSendResult,
  startTipRecord,
  tipHashFn,
  tipRecordErrorMessage,
  UNIT_FEE,
  writerTipSubject,
} from '../utils/tipQdn';
import { possessive } from '../utils/possessive';
import {
  articleSubject,
  bodyGoesOnChain,
  bodyTipField,
  buildBody,
  buildTree,
  newCommentId,
  threadKey,
} from '../utils/tqc1';
import {
  fetchOwnerBody,
  fetchThreadRows,
  listsSubjectRecord,
} from '../utils/tqc1Qdn';
import { useMentionSuggestions } from '../hooks/useMentionSuggestions';
import { MentionSuggestions } from './comments/MentionSuggestions';

const PRESET_AMOUNTS = [1, 5, 10];
const CUSTOM = 'custom';
const MAX_DECIMALS = 8;
const MAX_COMMENT = 4000;
/** A payment's signature is 87 or 88 characters: size the box by the longer. */
const SIGNATURE_FOR_SIZE = '1'.repeat(88);

const parseAmount = (value: string): number | null => {
  const trimmed = value.trim();
  if (!/^\d*\.?\d*$/.test(trimmed) || trimmed === '' || trimmed === '.') {
    return null;
  }
  const decimals = trimmed.split('.')[1] ?? '';
  if (decimals.length > MAX_DECIMALS) return null;
  const amount = Number(trimmed);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
};

const shortAddress = (address: string) =>
  `${address.slice(0, 6)}…${address.slice(-4)}`;

const getErrorMessage = (error: unknown): string => {
  if (typeof error === 'string' && error) return error;
  if (error && typeof error === 'object') {
    // Hub rejects with { error, code?, message }, where `error` may be a code
    // such as USER_DECLINED; Core rejects with { error: <number>, message }.
    if (
      'message' in error &&
      typeof error.message === 'string' &&
      error.message
    ) {
      return error.message;
    }
    if ('error' in error && typeof error.error === 'string' && error.error) {
      return error.error;
    }
  }
  return 'Please try again.';
};

const isDeclined = (error: unknown) =>
  !!error &&
  typeof error === 'object' &&
  (('code' in error && error.code === 'USER_DECLINED') ||
    ('error' in error && error.error === 'USER_DECLINED'));

// Hub stops waiting after a while, but its confirmation can stay open longer,
// so the tip may still be sent if the reader approves it afterwards.
/** How long after a timeout a new tip to the same name gets a warning. */
const TIMEOUT_WARNING_MS = 10 * 60 * 1000;
/** When a tip to each name (lower case) last timed out in Hub. */
const timedOutAt = new Map<string, number>();

/**
 * Words typed with a tip that timed out, by name and article, so they are
 * still there when the reader comes back to tip again.
 */
const keptComments = new Map<string, string>();
const keptKey = (name: string, article?: string) =>
  `${name.toLowerCase()}|${article ?? ''}`;

const isTimeout = (error: unknown) =>
  (!!error &&
    typeof error === 'object' &&
    'error' in error &&
    error.error === 'timeout') ||
  /timed out/i.test(getErrorMessage(error));

/** The account's QORT, or null when the node can't say. */
async function fetchBalance(address: string): Promise<number | null> {
  try {
    const response = await fetch(
      `/addresses/balance/${encodeURIComponent(address)}`
    );
    if (!response.ok) return null;
    const balance = Number(await response.text());
    return Number.isFinite(balance) ? balance : null;
  } catch {
    return null;
  }
}

export interface ThreadState {
  hasSubjectRecord: boolean;
  locked: boolean;
}

/** Whether the article's thread is closed, and whether it has its subject record. */
async function fetchThreadState(
  author: string,
  article: string
): Promise<ThreadState> {
  const S = await threadKey(articleSubject(author, article));
  const rows = await fetchThreadRows(S, { fresh: true });
  const tree = buildTree(rows, S, { owner: author });
  let { locked } = tree;
  // The author's record may keep its lists in its body only.
  if (tree.ownerRowNeedingBody) {
    const full = await fetchOwnerBody(tree.ownerRowNeedingBody);
    if (full) locked = full.locked;
  }
  // The same check as the tip's retry: a subject record still with Hub, or
  // a made-up one, isn't the thread's.
  return { hasSubjectRecord: await listsSubjectRecord(S, rows), locked };
}

export interface TipDialogProps {
  open: boolean;
  /** sent: the payment went through (its record and comment may follow). */
  onClose: (sent: boolean) => void;
  /** The author's registered name. */
  name: string;
  /**
   * The article being read. A tip also publishes a small record under the
   * tipper's name so it shows on the article, or without one, so it counts
   * on the writer's page.
   */
  articleIdentifier?: string;
  /** Offer to publish a comment with the tip (public articles only). */
  allowComment?: boolean;
  /** Words to start the comment with, such as a draft from the comment box. */
  initialComment?: string;
  /** The thread as the page already has it, to show at once (checked again). */
  knownThread?: ThreadState | null;
  /** Names to suggest after '@' (the author is always offered). */
  knownNames?: string[];
}

/** Choose an amount, add words if you like, and pay through Hub. */
export const TipDialog = ({
  open,
  onClose,
  name,
  articleIdentifier,
  allowComment = false,
  initialComment = '',
  knownThread = null,
  knownNames,
}: TipDialogProps) => {
  const { auth, identifierOperations } = useGlobal();
  const [owner, setOwner] = useState<string | null>(null);
  const [isLoadingOwner, setIsLoadingOwner] = useState(false);
  const [ownerError, setOwnerError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string>(String(PRESET_AMOUNTS[0]));
  const [customAmount, setCustomAmount] = useState('');
  const [comment, setComment] = useState('');
  const [thread, setThread] = useState<ThreadState | null>(null);
  const [threadFailed, setThreadFailed] = useState(false);
  const [balance, setBalance] = useState<number | null>(null);
  const [phase, setPhase] = useState<'idle' | 'checking' | 'paying'>('idle');
  // The last tip to this name may still go through: say so before another.
  const [mayBeSent, setMayBeSent] = useState(false);
  // The box holds the words kept from that tip.
  const [commentKept, setCommentKept] = useState(false);
  const amountLabelId = useId();
  const busy = phase !== 'idle';
  const commentRef = useRef<HTMLTextAreaElement | null>(null);
  const mentionNames = useMemo(
    () => (knownNames?.length ? knownNames : [name]),
    [knownNames, name]
  );
  const mentions = useMentionSuggestions({
    text: comment,
    setText: setComment,
    maxLength: MAX_COMMENT,
    knownNames: mentionNames,
    inputRef: commentRef,
  });

  // Without a name to publish under, a tip is a payment only.
  const canRecord = !!auth?.name;
  const commentOffered =
    allowComment && !!articleIdentifier && canRecord && !thread?.locked;
  // Until the thread is known (open or closed) the box waits, so nothing
  // typed in it can vanish or be left out of the send. If it couldn't be
  // checked, Send checks it again.
  const commentReady = commentOffered && (!!thread || threadFailed);
  const waitingForThread =
    commentOffered && !commentReady && comment.trim() !== '';

  // Only the latest lookup may set the owner, so a slow answer for a previous
  // author can't replace the current one.
  const lookupIdRef = useRef(0);

  const loadOwner = useCallback(() => {
    if (!name) return;
    const lookupId = ++lookupIdRef.current;
    const isCurrent = () => lookupIdRef.current === lookupId;
    setIsLoadingOwner(true);
    setOwnerError(null);
    nameOwner(name)
      .then((address) => {
        if (!isCurrent()) return;
        if (!address) throw new Error('Please try again.');
        setOwner(address);
      })
      .catch((error) => {
        if (isCurrent()) {
          setOwner(null);
          setOwnerError(getErrorMessage(error));
        }
      })
      .finally(() => {
        if (isCurrent()) setIsLoadingOwner(false);
      });
  }, [name]);

  // Each time it opens: the first preset, the words handed in (or those
  // kept from a tip that timed out), and fresh looks at the wallet, the
  // balance and the thread.
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setSelected(String(PRESET_AMOUNTS[0]));
    setCustomAmount('');
    const kept = initialComment
      ? undefined
      : keptComments.get(keptKey(name, articleIdentifier));
    setComment(initialComment || kept || '');
    setCommentKept(!!kept);
    mentions.close();
    setThread(knownThread);
    setThreadFailed(false);
    setBalance(null);
    const lastTimeout = timedOutAt.get(name.toLowerCase());
    setMayBeSent(
      lastTimeout !== undefined && Date.now() - lastTimeout < TIMEOUT_WARNING_MS
    );
    loadOwner();
    if (auth?.address) {
      fetchBalance(auth.address).then((value) => alive && setBalance(value));
    }
    if (allowComment && canRecord && articleIdentifier) {
      fetchThreadState(name, articleIdentifier)
        .then((state) => alive && setThread(state))
        .catch(() => {
          if (alive) setThreadFailed(true);
        });
    }
    return () => {
      alive = false;
      lookupIdRef.current += 1;
    };
    // Only on opening: the words handed in are read once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, name, articleIdentifier]);

  const amount =
    selected === CUSTOM ? parseAmount(customAmount) : Number(selected);
  const customInvalid =
    selected === CUSTOM && customAmount.trim() !== '' && amount === null;
  const words = commentReady ? comment.trim() : '';
  // Hub's fee for the payment and for each resource published after it.
  const resources = canRecord
    ? 1 + (words ? (thread?.hasSubjectRecord === false ? 2 : 1) : 0)
    : 0;
  const needed =
    amount !== null
      ? Math.round((amount + UNIT_FEE * (1 + resources)) * 1e8) / 1e8
      : null;
  const short = balance !== null && needed !== null && balance < needed;
  const isOwnWallet = !!owner && owner === auth?.address;
  // The comment box follows the shared size rule: bigger while the body,
  // tip included, still fits on the chain.
  const onChain =
    !comment.trim() ||
    bodyGoesOnChain(
      buildBody({
        text: comment,
        extras: bodyTipField({
          signature: SIGNATURE_FOR_SIZE,
          amount: amount ?? 1,
        }),
      })
    );

  const handleClose = () => {
    if (!busy) onClose(false);
  };

  const handleSend = async () => {
    if (!name || !owner || amount === null || busy || isOwnWallet) return;
    if (waitingForThread) return;
    setPhase('checking');
    try {
      let hasSubjectRecord: boolean | undefined;
      if (words && articleIdentifier) {
        // The author may have closed comments since the dialog opened.
        let state: ThreadState;
        try {
          state = await fetchThreadState(name, articleIdentifier);
        } catch {
          showError(
            "The comments couldn't be checked, so your tip wasn't sent. Try again, or clear the comment to send the tip alone."
          );
          return;
        }
        setThread(state);
        if (state.locked) {
          showError(
            "The author closed comments on this article, so your tip wasn't sent. You can still send it without words."
          );
          return;
        }
        hasSubjectRecord = state.hasSubjectRecord;
      }
      if (auth?.address) {
        const latest = await fetchBalance(auth.address);
        setBalance(latest);
        const fees =
          1 +
          (canRecord ? 1 : 0) +
          (words ? (hasSubjectRecord === false ? 2 : 1) : 0);
        if (latest !== null && latest < amount + UNIT_FEE * fees) return;
      }
      const C = words ? newCommentId() : null;
      setPhase('paying');
      const since = Date.now();
      const result = await qortalRequest({
        action: 'SEND_COIN',
        coin: 'QORT',
        recipient: owner,
        amount,
      });
      const refused = sendResultError(result);
      if (refused) throw refused;
      keptComments.delete(keptKey(name, articleIdentifier));
      showSuccess(`Thank you! You sent ${formatQort(amount)} QORT to ${name}.`);
      onClose(true);
      // Paid. Now tie the payment to the article, or to the writer's page;
      // a failure here never touches the payment, and the reader can try
      // again.
      if (auth?.name && auth.address && identifierOperations) {
        startTipRecord(
          {
            name: auth.name,
            article: articleIdentifier ?? writerTipSubject(name),
            author: name,
            amount,
            signature: signatureFromSendResult(result),
            sender: auth.address,
            recipient: owner,
            since,
            comment: C ? { C, text: words } : null,
            hasSubjectRecord,
          },
          tipHashFn(identifierOperations)
        ).catch((error) =>
          showError(
            tipRecordErrorMessage(
              error,
              articleIdentifier ? 'article' : 'writer'
            )
          )
        );
      }
    } catch (error) {
      if (isTimeout(error)) {
        timedOutAt.set(name.toLowerCase(), Date.now());
        if (comment.trim()) {
          keptComments.set(keptKey(name, articleIdentifier), comment);
        }
        showError(
          comment.trim()
            ? "Hub didn't answer in time, so the tip may still go through. Check your wallet before you try again: your comment will still be here."
            : "Hub didn't answer in time, so the tip may still go through. Check your wallet before you try again."
        );
        onClose(false);
      } else if (isDeclined(error)) {
        showError("Your tip wasn't sent. You cancelled it in Hub.");
      } else {
        showError(`Your tip wasn't sent. ${getErrorMessage(error)}`);
      }
    } finally {
      setPhase('idle');
    }
  };

  const steps = !canRecord
    ? 'Hub will ask you to confirm, and a small network fee applies.'
    : words
      ? 'Hub will ask you to confirm the payment (a small network fee applies), then to publish your tip and comment on this article.'
      : articleIdentifier
        ? 'Hub will ask you to confirm the payment (a small network fee applies), then a public note so your tip shows on this article.'
        : 'Hub will ask you to confirm the payment (a small network fee applies), then a public note so your tip counts on their page.';

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ pb: 1 }}>Tip {name}</DialogTitle>
      <DialogContent>
        {mayBeSent && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            Your last tip to {name} may still go through: Hub didn&apos;t answer
            in time. Check your wallet before you send another.
            {commentKept && allowComment
              ? ' Your comment from then is in the box below.'
              : ''}
          </Alert>
        )}
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Enjoying their work? Send {name} some QORT as a thank-you.
        </Typography>

        <Typography
          id={amountLabelId}
          variant="caption"
          color="text.secondary"
          component="div"
          sx={{ mb: 0.5 }}
        >
          Amount (QORT)
        </Typography>
        <ToggleButtonGroup
          value={selected}
          exclusive
          fullWidth
          color="primary"
          disabled={busy}
          onChange={(_, value: string | null) => {
            if (value) setSelected(value);
          }}
          aria-labelledby={amountLabelId}
          sx={{
            mb: 2,
            '& .MuiToggleButton-root': {
              textTransform: 'none',
              whiteSpace: 'nowrap',
              px: { xs: 1, sm: 1.5 },
            },
          }}
        >
          {PRESET_AMOUNTS.map((preset) => (
            <ToggleButton key={preset} value={String(preset)}>
              {preset}
            </ToggleButton>
          ))}
          <ToggleButton value={CUSTOM}>Custom</ToggleButton>
        </ToggleButtonGroup>

        {selected === CUSTOM && (
          <TextField
            autoFocus
            fullWidth
            size="small"
            label="Custom amount"
            value={customAmount}
            disabled={busy}
            onChange={(e) => setCustomAmount(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSend();
            }}
            error={customInvalid}
            helperText={
              customInvalid
                ? `Enter a number above 0, with up to ${MAX_DECIMALS} decimals.`
                : ' '
            }
            slotProps={{
              htmlInput: { inputMode: 'decimal' },
              input: {
                endAdornment: (
                  <InputAdornment position="end">QORT</InputAdornment>
                ),
              },
            }}
            sx={{ mb: 1 }}
          />
        )}

        {commentOffered && (
          <TextField
            fullWidth
            multiline
            minRows={2}
            maxRows={6}
            label="Add a comment with your tip"
            placeholder="Optional"
            value={comment}
            disabled={busy || !commentReady}
            autoFocus={!!initialComment && selected !== CUSTOM}
            inputRef={commentRef}
            onChange={(e) => {
              const value = e.target.value.slice(0, MAX_COMMENT);
              setComment(value);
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
                handleSend();
              }
            }}
            helperText={
              commentReady
                ? `Optional. Shown in the comments with your tip, as ${auth?.name}.`
                : 'Checking the comments…'
            }
            slotProps={{ htmlInput: { maxLength: MAX_COMMENT } }}
            sx={{
              mb: 1.5,
              '& .MuiInputBase-input': {
                fontSize: onChain ? '1.25rem' : '1rem',
                lineHeight: 1.5,
                transition: 'font-size 150ms ease',
              },
            }}
          />
        )}
        {commentOffered && (
          <MentionSuggestions
            suggestions={mentions.suggestions}
            active={mentions.active}
            onPick={mentions.pick}
            floating={false}
          />
        )}

        <Box sx={{ minHeight: 20 }} aria-live="polite">
          {isLoadingOwner ? (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <CircularProgress size={14} />
              <Typography variant="caption" color="text.secondary">
                Finding {possessive(name)} wallet…
              </Typography>
            </Box>
          ) : ownerError ? (
            <Typography variant="caption" color="error">
              Couldn&apos;t find {possessive(name)} wallet. {ownerError}
            </Typography>
          ) : isOwnWallet ? (
            <Typography variant="caption" color="error">
              {name} is a name of your own account, so there is nobody to tip.
            </Typography>
          ) : owner ? (
            <Typography variant="caption" color="text.secondary">
              Goes to {possessive(name)} wallet ({shortAddress(owner)}). {steps}
            </Typography>
          ) : null}
          {short && needed !== null && balance !== null && (
            <Typography
              variant="caption"
              color="error"
              component="div"
              sx={{ mt: 0.5 }}
            >
              Not enough QORT: this needs {formatQort(needed)} QORT (the tip and
              the network fees), and your balance is {formatQort(balance)} QORT.
            </Typography>
          )}
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        {ownerError && !isLoadingOwner ? (
          <Button onClick={loadOwner} sx={{ mr: 'auto' }}>
            Try again
          </Button>
        ) : null}
        <Button onClick={handleClose} disabled={busy}>
          Cancel
        </Button>
        <Button
          variant="contained"
          onClick={handleSend}
          disabled={
            !owner ||
            amount === null ||
            busy ||
            short ||
            isOwnWallet ||
            waitingForThread
          }
          startIcon={
            busy ? <CircularProgress size={18} color="inherit" /> : null
          }
          sx={{ textTransform: 'none', fontWeight: 600 }}
        >
          {phase === 'checking'
            ? 'Checking…'
            : phase === 'paying'
              ? 'Waiting for Hub…'
              : amount !== null
                ? `Send ${formatQort(amount)} QORT`
                : 'Send tip'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
