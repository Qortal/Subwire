import { useEffect, useRef, useState } from 'react';
import { useAtomValue } from 'jotai';
import { useLocation } from 'react-router-dom';
import { Button, IconButton, Snackbar } from '@mui/material';
import { Close as CloseIcon } from '@mui/icons-material';
import { hiddenPublisherChangeAtom } from '../state/global/hiddenPublishers';
import { useHiddenPublishers } from '../hooks/useHiddenPublishers';

/**
 * "<name> hidden" with Undo, after a publisher is hidden or shown again
 * anywhere in the app. Mounted once, next to the pages.
 */
export const HiddenPublisherSnackbar = () => {
  const change = useAtomValue(hiddenPublisherChangeAtom);
  const { setHidden } = useHiddenPublishers();
  const [openId, setOpenId] = useState<number | null>(null);
  // Only keyboard focus holds it open; after a click it hides as usual
  const [hasFocus, setHasFocus] = useState(false);
  const undoRef = useRef<HTMLButtonElement>(null);
  // Whether the reader last used the keyboard or a pointer
  const usedKeyboardRef = useRef(false);
  const { pathname } = useLocation();

  useEffect(() => {
    const onKey = () => {
      usedKeyboardRef.current = true;
    };
    const onPointer = () => {
      usedKeyboardRef.current = false;
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPointer, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPointer, true);
    };
  }, []);

  useEffect(() => {
    if (!change) return;
    setOpenId(change.id);
    setHasFocus(false);
    // The card that was hidden took keyboard focus with it: hand it to
    // Undo. Not after a click, where focus in it would hold it open.
    if (!usedKeyboardRef.current) return;
    const timer = setTimeout(() => {
      const active = document.activeElement;
      if (!active || active === document.body) undoRef.current?.focus();
    }, 50);
    return () => clearTimeout(timer);
  }, [change]);

  // It's about the page it was raised on: close it on another page
  const pathnameRef = useRef(pathname);
  useEffect(() => {
    if (pathnameRef.current === pathname) return;
    pathnameRef.current = pathname;
    setOpenId(null);
  }, [pathname]);

  const open = !!change && openId === change.id;

  const handleClose = (_: unknown, reason?: string) => {
    if (reason === 'clickaway') return;
    setOpenId(null);
  };

  const handleUndo = () => {
    if (!change || !open) return;
    setHidden(change.name, !change.hidden, { notify: false });
    setOpenId(null);
  };

  return (
    <Snackbar
      key={change?.id}
      open={open}
      autoHideDuration={hasFocus ? null : 6000}
      onClose={handleClose}
      onFocus={(event) => setHasFocus(event.target.matches(':focus-visible'))}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setHasFocus(false);
        }
      }}
      message={
        change
          ? change.hidden
            ? `${change.name} hidden from Discover, Home and search`
            : `${change.name} is shown again`
          : undefined
      }
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      action={
        <>
          <Button
            ref={undoRef}
            color="primary"
            size="small"
            onClick={handleUndo}
          >
            Undo
          </Button>
          <IconButton
            size="small"
            color="inherit"
            aria-label="Dismiss"
            onClick={() => setOpenId(null)}
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        </>
      }
    />
  );
};
