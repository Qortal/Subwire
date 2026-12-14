import { useId, useState } from 'react';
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
  ListItemAvatar,
  ListItemButton,
  ListItemText,
  Typography,
} from '@mui/material';
import { useGlobal, showError, showSuccess } from 'qapp-core';
import { formatDistanceToNowStrict } from 'date-fns';
import { LazyAvatar } from './LazyAvatar';
import { avatarUrl } from '../utils/avatarUrl';
import { useArticleTips } from '../hooks/useArticleTips';
import {
  formatQort,
  retryTipRecord,
  tipHashFn,
  tipRecordErrorMessage,
  type Tipper,
} from '../utils/tipQdn';

const MAX_AVATARS = 7;

const pendingAvatarSx = {
  opacity: 0.6,
  outline: '2px dashed',
  outlineColor: 'primary.main',
  outlineOffset: '-2px',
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
}

/** Who tipped an article: overlapping avatars and the total, with a list. */
export const TipSupporters = ({ article, author }: TipSupportersProps) => {
  const { identifierOperations } = useGlobal();
  const { tippers, total, unrecorded, recording } = useArticleTips(
    article,
    author
  );
  const [open, setOpen] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const titleId = useId();

  if (!tippers.length) return null;

  const totalText = `${formatQort(total)} QORT`;
  const summary = `${totalText} tipped by ${supporterLabel(tippers.length)}`;
  const canRetry = unrecorded.length > 0 && !recording;

  const handleRetry = async () => {
    if (!identifierOperations || isRetrying) return;
    setIsRetrying(true);
    try {
      const hash = tipHashFn(identifierOperations);
      for (const tip of unrecorded) {
        await retryTipRecord(tip, hash);
      }
      showSuccess('Thanks! Your tip now shows on this article.');
    } catch (error) {
      showError(tipRecordErrorMessage(error));
    } finally {
      setIsRetrying(false);
    }
  };

  const retryButton = canRetry ? (
    <Button
      size="small"
      onClick={handleRetry}
      disabled={isRetrying}
      startIcon={
        isRetrying ? <CircularProgress size={14} color="inherit" /> : null
      }
      sx={{ textTransform: 'none' }}
    >
      Show my tip on this article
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
        onClick={() => setOpen(true)}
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
              <ListItemButton
                key={tipper.name}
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
                      : unrecorded.length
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
