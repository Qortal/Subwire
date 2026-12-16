// A draft delete that is still waiting for Undo when the app is closed or
// reloaded can't finish in IndexedDB before the page goes away. It is noted
// here synchronously instead, and finished the next time drafts are loaded.
const PENDING_DRAFT_DELETE_KEY = 'subwire_pending_draft_delete';

interface PendingDraftDelete {
  userName: string;
  draftId: string;
}

export function rememberPendingDraftDelete(userName: string, draftId: string) {
  try {
    const pending: PendingDraftDelete = { userName, draftId };
    localStorage.setItem(PENDING_DRAFT_DELETE_KEY, JSON.stringify(pending));
  } catch {
    // Storage may be unavailable; the delete then only finishes if it can
  }
}

/** Returns the pending draft id for this user, if any, and forgets it. */
export function takePendingDraftDelete(userName: string): string | null {
  try {
    const raw = localStorage.getItem(PENDING_DRAFT_DELETE_KEY);
    if (!raw) return null;
    const pending = JSON.parse(raw) as Partial<PendingDraftDelete>;
    if (pending.userName !== userName || typeof pending.draftId !== 'string') {
      return null;
    }
    localStorage.removeItem(PENDING_DRAFT_DELETE_KEY);
    return pending.draftId;
  } catch {
    return null;
  }
}
