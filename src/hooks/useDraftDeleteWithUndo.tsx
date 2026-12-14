import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { Button, Snackbar } from '@mui/material';
import { deleteDraft, type ArticleDraft } from '../utils/draftStorage';
import { rememberPendingDraftDelete } from '../utils/pendingDraftDelete';

const UNDO_WINDOW_MS = 5000;

interface PendingDelete {
  userName: string;
  draft: ArticleDraft;
}

const byNewestFirst = (a: ArticleDraft, b: ArticleDraft) =>
  b.updatedAt - a.updatedAt;

/**
 * Removes a draft from the list right away and shows a "Draft deleted · Undo"
 * snackbar. The draft is only removed from storage once the snackbar closes,
 * another draft is deleted, or the page or app is left, so Undo can simply put
 * it back in the list.
 */
export function useDraftDeleteWithUndo(
  setDrafts: Dispatch<SetStateAction<ArticleDraft[]>>
) {
  const [pending, setPending] = useState<PendingDelete | null>(null);
  const pendingRef = useRef<PendingDelete | null>(null);

  const commitPending = useCallback(() => {
    const toDelete = pendingRef.current;
    if (!toDelete) return;
    pendingRef.current = null;
    deleteDraft(toDelete.userName, toDelete.draft.id).catch((error) => {
      console.error('Error deleting draft:', error);
      setDrafts((prev) => [...prev, toDelete.draft].sort(byNewestFirst));
    });
  }, [setDrafts]);

  const deleteWithUndo = useCallback(
    (userName: string, draft: ArticleDraft) => {
      commitPending();
      const next = { userName, draft };
      pendingRef.current = next;
      setPending(next);
      setDrafts((prev) => prev.filter((d) => d.id !== draft.id));
    },
    [commitPending, setDrafts]
  );

  const undo = useCallback(() => {
    const toRestore = pendingRef.current;
    pendingRef.current = null;
    setPending(null);
    if (!toRestore) return;
    setDrafts((prev) =>
      prev.some((d) => d.id === toRestore.draft.id)
        ? prev
        : [...prev, toRestore.draft].sort(byNewestFirst)
    );
  }, [setDrafts]);

  const handleClose = useCallback(
    (_event: unknown, reason?: string) => {
      if (reason === 'clickaway') return;
      commitPending();
      setPending(null);
    },
    [commitPending]
  );

  // Leaving the page finishes a delete that is still waiting for Undo.
  // Unmount cleanups don't run when the whole app is closed or reloaded, and
  // an IndexedDB delete started then can't finish, so pagehide also notes the
  // delete for the next time drafts are loaded.
  useEffect(() => {
    const onPageHide = () => {
      const toDelete = pendingRef.current;
      if (toDelete) {
        rememberPendingDraftDelete(toDelete.userName, toDelete.draft.id);
      }
      commitPending();
      setPending(null);
    };
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      commitPending();
    };
  }, [commitPending]);

  const undoSnackbar = (
    <Snackbar
      key={pending?.draft.id}
      open={!!pending}
      autoHideDuration={UNDO_WINDOW_MS}
      onClose={handleClose}
      message="Draft deleted"
      action={
        <Button color="primary" size="small" onClick={undo}>
          Undo
        </Button>
      }
    />
  );

  return { deleteWithUndo, undoSnackbar };
}
