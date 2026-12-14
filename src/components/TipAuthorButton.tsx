import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import { VolunteerActivism } from '@mui/icons-material';
import { useGlobal, showError, showSuccess } from 'qapp-core';
import {
  sendResultError,
  signatureFromSendResult,
  startTipRecord,
  tipHashFn,
  tipRecordErrorMessage,
} from '../utils/tipQdn';

const PRESET_AMOUNTS = [1, 5, 10];
const CUSTOM = 'custom';
const MAX_DECIMALS = 8;

// One lookup per name, shared by every Tip button on the page.
const ownerCache = new Map<string, Promise<string>>();

const getNameOwner = (name: string): Promise<string> => {
  const cached = ownerCache.get(name);
  if (cached) return cached;
  const lookup = qortalRequest({ action: 'GET_NAME_DATA', name }).then(
    (data: { owner?: string } | null) => {
      if (!data?.owner) throw new Error('This name has no owner');
      return data.owner;
    }
  );
  ownerCache.set(name, lookup);
  lookup.catch(() => ownerCache.delete(name));
  return lookup;
};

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
const isTimeout = (error: unknown) =>
  (!!error &&
    typeof error === 'object' &&
    'error' in error &&
    error.error === 'timeout') ||
  /timed out/i.test(getErrorMessage(error));

const formatAmount = (amount: number) =>
  amount.toLocaleString('en-US', { maximumFractionDigits: MAX_DECIMALS });

const heroIconSx = {
  color: 'white',
  bgcolor: 'rgba(255, 255, 255, 0.1)',
  '&:hover': { bgcolor: 'rgba(255, 255, 255, 0.2)' },
};

const heroButtonSx = {
  bgcolor: 'rgba(255, 255, 255, 0.2)',
  backdropFilter: 'blur(10px)',
  color: 'white',
  borderRadius: 2,
  px: { xs: 3, sm: 4 },
  py: { xs: 1.25, sm: 1.5 },
  fontSize: { xs: '0.875rem', sm: '1rem' },
  textTransform: 'none',
  fontWeight: 600,
  border: '1px solid rgba(255, 255, 255, 0.3)',
  width: { xs: '100%', sm: 'auto' },
  '&:hover': {
    bgcolor: 'rgba(255, 255, 255, 0.3)',
    border: '1px solid rgba(255, 255, 255, 0.3)',
  },
};

interface TipAuthorButtonProps {
  /** The author's registered name. */
  name?: string;
  /**
   * The article being read. When set, a tip also publishes a small record
   * under the tipper's name so it shows on the article.
   */
  articleIdentifier?: string;
  /**
   * `hero-icon`: round icon on a dark cover image (article header).
   * `hero-button`: labelled button on a dark cover image (profile header).
   * `inline`: labelled button on the page background (end of article).
   */
  appearance?: 'hero-icon' | 'hero-button' | 'inline';
}

export const TipAuthorButton = ({
  name,
  articleIdentifier,
  appearance = 'inline',
}: TipAuthorButtonProps) => {
  const { auth, identifierOperations } = useGlobal();
  const [open, setOpen] = useState(false);
  const [owner, setOwner] = useState<string | null>(null);
  const [isLoadingOwner, setIsLoadingOwner] = useState(false);
  const [ownerError, setOwnerError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string>(String(PRESET_AMOUNTS[0]));
  const [customAmount, setCustomAmount] = useState('');
  const [isSending, setIsSending] = useState(false);
  const amountLabelId = useId();

  const isSignedIn = !!auth?.address;
  const isOwnName = !!name && auth?.name === name;
  // Tips from the profile page, or without a name to publish under, are
  // payments only.
  const canRecord = !!articleIdentifier && !!auth?.name;

  // Only the latest lookup may set the owner, so a slow answer for a previous
  // author can't replace the current one.
  const lookupIdRef = useRef(0);

  const loadOwner = useCallback(() => {
    if (!name) return;
    const lookupId = ++lookupIdRef.current;
    const isCurrent = () => lookupIdRef.current === lookupId;
    setIsLoadingOwner(true);
    setOwnerError(null);
    getNameOwner(name)
      .then((address) => {
        if (isCurrent()) setOwner(address);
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

  useEffect(() => {
    setOpen(false);
    setOwner(null);
    setOwnerError(null);
    setIsLoadingOwner(false);
    if (!isSignedIn || isOwnName) return;
    loadOwner();
    return () => {
      lookupIdRef.current += 1;
    };
  }, [isSignedIn, isOwnName, loadOwner]);

  const amount =
    selected === CUSTOM ? parseAmount(customAmount) : Number(selected);
  const customInvalid =
    selected === CUSTOM && customAmount.trim() !== '' && amount === null;

  const handleOpen = () => {
    setSelected(String(PRESET_AMOUNTS[0]));
    setCustomAmount('');
    setOpen(true);
    if (!owner && !isLoadingOwner) loadOwner();
  };

  const handleClose = () => {
    if (!isSending) setOpen(false);
  };

  const handleSend = async () => {
    if (!name || !owner || amount === null || isSending) return;
    setIsSending(true);
    const since = Date.now();
    try {
      const result = await qortalRequest({
        action: 'SEND_COIN',
        coin: 'QORT',
        recipient: owner,
        amount,
      });
      const refused = sendResultError(result);
      if (refused) throw refused;
      showSuccess(
        `Thank you! You sent ${formatAmount(amount)} QORT to ${name}.`
      );
      setOpen(false);
      // Paid. Now tie the payment to the article; a failure here never
      // touches the payment, and the reader can try the record again.
      if (
        articleIdentifier &&
        auth?.name &&
        auth.address &&
        identifierOperations
      ) {
        startTipRecord(
          {
            name: auth.name,
            article: articleIdentifier,
            author: name,
            amount,
            signature: signatureFromSendResult(result),
            sender: auth.address,
            recipient: owner,
            since,
          },
          tipHashFn(identifierOperations)
        ).catch((error) => showError(tipRecordErrorMessage(error)));
      }
    } catch (error) {
      if (isTimeout(error)) {
        showError(
          "Hub didn't answer in time, so the tip may still go through. Check your wallet before you try again."
        );
        setOpen(false);
      } else if (isDeclined(error)) {
        showError("Your tip wasn't sent. You cancelled it in Hub.");
      } else {
        showError(`Your tip wasn't sent. ${getErrorMessage(error)}`);
      }
    } finally {
      setIsSending(false);
    }
  };

  // Hidden when signed out, on your own name, or when the name is owned by
  // the signed-in account under another of its names.
  if (!name || !isSignedIn || isOwnName || owner === auth?.address) {
    return null;
  }

  const label = `Tip ${name}`;

  const trigger =
    appearance === 'hero-icon' ? (
      <Tooltip title={label}>
        <IconButton aria-label={label} onClick={handleOpen} sx={heroIconSx}>
          <VolunteerActivism />
        </IconButton>
      </Tooltip>
    ) : (
      <Button
        variant={appearance === 'hero-button' ? 'contained' : 'outlined'}
        startIcon={<VolunteerActivism />}
        onClick={handleOpen}
        sx={
          appearance === 'hero-button'
            ? heroButtonSx
            : { textTransform: 'none', fontWeight: 600, borderRadius: 2 }
        }
      >
        {appearance === 'hero-button' ? 'Tip' : 'Tip the author'}
      </Button>
    );

  return (
    <>
      {trigger}
      <Dialog open={open} onClose={handleClose} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ pb: 1 }}>Tip {name}</DialogTitle>
        <DialogContent>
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
            disabled={isSending}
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
              disabled={isSending}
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

          <Box sx={{ minHeight: 20 }}>
            {isLoadingOwner ? (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <CircularProgress size={14} />
                <Typography variant="caption" color="text.secondary">
                  Finding {name}&apos;s wallet…
                </Typography>
              </Box>
            ) : ownerError ? (
              <Typography variant="caption" color="error">
                Couldn&apos;t find {name}&apos;s wallet. {ownerError}
              </Typography>
            ) : owner ? (
              <Typography variant="caption" color="text.secondary">
                Goes to {name}&apos;s wallet ({shortAddress(owner)}).{' '}
                {canRecord
                  ? 'Hub will ask you to confirm the payment (a small network fee applies), then a public note so your tip shows on this article.'
                  : 'Hub will ask you to confirm, and a small network fee applies.'}
              </Typography>
            ) : null}
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          {ownerError && !isLoadingOwner ? (
            <Button onClick={loadOwner} sx={{ mr: 'auto' }}>
              Try again
            </Button>
          ) : null}
          <Button onClick={handleClose} disabled={isSending}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleSend}
            disabled={!owner || amount === null || isSending}
            startIcon={
              isSending ? <CircularProgress size={18} color="inherit" /> : null
            }
            sx={{ textTransform: 'none', fontWeight: 600 }}
          >
            {isSending
              ? 'Waiting for Hub…'
              : amount !== null
                ? `Send ${formatAmount(amount)} QORT`
                : 'Send tip'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};
