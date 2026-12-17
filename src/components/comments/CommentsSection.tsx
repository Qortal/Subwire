import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Skeleton,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { Lock as LockIcon } from '@mui/icons-material';
import { showError, showSuccess, useGlobal } from 'qapp-core';
import {
  articleSubject,
  commentIdentifier,
  readBodyTip,
  tipsAgree,
  type OwnerSettings,
  type Tqc1Node,
} from '../../utils/tqc1';
import {
  commentShows,
  fetchOwnerBody,
  flattenNodes,
} from '../../utils/tqc1Qdn';
import { bodyKey, useCommentThread } from '../../hooks/useCommentThread';
import { useCommentTips } from '../../hooks/useCommentTips';
import {
  getOwnTips,
  nameOwner,
  peekArticleTips,
  subscribeOwnTips,
} from '../../utils/tipQdn';
import { TipDialog } from '../TipDialog';
import { onFocusComment, takePendingFocus } from '../../utils/scrollToComments';
import { CommentComposer } from './CommentComposer';
import { CommentItem, type CommentContext } from './CommentItem';
import { UnpublishedTipComment } from './UnpublishedTipComment';

const ORDER_KEY = 'subwire_comments_order';
const PAGE_SIZE = 20;

type Order = 'newest' | 'oldest';

const readOrder = (): Order => {
  try {
    return localStorage.getItem(ORDER_KEY) === 'oldest' ? 'oldest' : 'newest';
  } catch {
    return 'newest';
  }
};

interface CommentsSectionProps {
  /** The article's publisher (its QDN name). */
  publisher: string;
  identifier: string;
  articleTitle?: string;
  /** Group (subscriber-only) articles have no comments: they would be public. */
  isGroup: boolean;
  /** A comment to bring into view, from a `?comment=` link. */
  highlightC?: string | null;
}

export default function CommentsSection({
  publisher,
  identifier,
  articleTitle,
  isGroup,
  highlightC,
}: CommentsSectionProps) {
  const { auth } = useGlobal();
  const myName = auth?.name || '';
  const subject = useMemo(
    () => articleSubject(publisher, identifier),
    [publisher, identifier]
  );
  const thread = useCommentThread({
    subject,
    publisher,
    enabled: !isGroup && !!publisher && !!identifier,
  });
  const { tree, status } = thread;
  const tips = useCommentTips({
    S: thread.S,
    publisher,
    tree,
    bodies: thread.bodies,
  });
  const [authorAddress, setAuthorAddress] = useState<string | null>(null);
  const [tipText, setTipText] = useState<string | null>(null);
  const tipDone = useRef<((sent: boolean) => void) | null>(null);
  const ownTips = useSyncExternalStore(subscribeOwnTips, () =>
    getOwnTips(identifier)
  );
  const [order, setOrder] = useState<Order>(readOrder);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [glowC, setGlowC] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<Tqc1Node | null>(null);
  const [finishing, setFinishing] = useState(false);
  // The comment to bring into view: from a `?comment=` link or from the
  // page (a supporter's "View comment"). seq tells two asks for one apart.
  const [focus, setFocus] = useState<{ C: string; seq: number } | null>(() => {
    const C = takePendingFocus();
    return C ? { C, seq: 1 } : null;
  });
  const handledFocus = useRef(0);
  const focusSeq = useRef(1);

  const knownNames = useMemo(() => {
    const names = new Map<string, string>();
    names.set(publisher.toLowerCase(), publisher);
    for (const node of flattenNodes(tree?.comments || [])) {
      if (!names.has(node.name.toLowerCase())) {
        names.set(node.name.toLowerCase(), node.name);
      }
    }
    return [...names.values()];
  }, [tree, publisher]);

  const { pinnedNodes, rest } = useMemo(() => {
    if (!tree) return { pinnedNodes: [], rest: [] };
    const pinnedNodes = tree.pinned
      .map((C) => tree.byC.get(C))
      .filter((n): n is Tqc1Node => !!n && !n.deleted);
    // A pinned comment moves to the top with its replies; a pinned reply
    // shows there on its own and stays in its thread too.
    const movedUp = new Set(
      pinnedNodes.filter((n) => tree.comments.includes(n))
    );
    const top = tree.comments.filter((n) => !movedUp.has(n) && commentShows(n));
    if (order === 'newest') top.reverse();
    return { pinnedNodes, rest: top };
  }, [tree, order]);

  useEffect(() => {
    if (highlightC) setFocus({ C: highlightC, seq: ++focusSeq.current });
  }, [highlightC]);

  useEffect(
    () => onFocusComment((C) => setFocus({ C, seq: ++focusSeq.current })),
    []
  );

  const glow = useCallback((C: string) => {
    setTimeout(() => {
      const element = document.getElementById(`comment-${C}`);
      element?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      // Screen readers and keyboards land on it too.
      if (element) {
        element.setAttribute('tabindex', '-1');
        element.focus({ preventScroll: true });
      }
      setGlowC(C);
      setTimeout(() => setGlowC(null), 2100);
    }, 150);
  }, []);

  // A comment asked for: open the replies on its way, scroll to it and glow.
  useEffect(() => {
    if (!focus || handledFocus.current === focus.seq) return;
    const highlightC = focus.C;
    // Your tip's comment that isn't published yet is shown apart.
    if (
      document.getElementById(`comment-${highlightC}`) &&
      !tree?.byC.has(highlightC)
    ) {
      handledFocus.current = focus.seq;
      glow(highlightC);
      return;
    }
    if (!tree) return;
    const target = tree.byC.get(highlightC);
    if (!target) return;
    handledFocus.current = focus.seq;
    const path: Tqc1Node[] = [];
    let node: Tqc1Node | undefined = target;
    const seen = new Set<string>();
    while (node && node.P !== '0' && !seen.has(node.C)) {
      seen.add(node.C);
      const parent = tree.byC.get(node.P);
      if (!parent || !parent.replies.includes(node)) break;
      path.push(parent);
      node = parent;
    }
    setExpanded((prev) => new Set([...prev, ...path.map((n) => n.C)]));
    const topNode = node;
    const index = rest.findIndex((n) => n === topNode);
    if (index >= limit) setLimit(index + 1);
    glow(highlightC);
  }, [tree, focus, rest, limit, glow]);

  // Your comment went out without the thread's subject record: send it.
  const finishComment = async () => {
    const owed = thread.owedSubject;
    if (!owed || finishing) return;
    setFinishing(true);
    let done = false;
    try {
      done = await thread.finishSubjectRecord();
    } finally {
      setFinishing(false);
    }
    if (done) {
      showSuccess('Your comment is fully published.');
      // The button goes: focus follows the comment.
      setFocus({ C: owed.C, seq: ++focusSeq.current });
    }
  };

  const moderate = async (change: (now: OwnerSettings) => OwnerSettings) => {
    if (!tree) return;
    let now: OwnerSettings = {
      hidden: [...tree.hidden],
      pinned: tree.pinned,
      locked: tree.locked,
    };
    // The record's lists may be in its body only: never write over them unread.
    if (tree.ownerRowNeedingBody) {
      const full = await fetchOwnerBody(tree.ownerRowNeedingBody);
      if (!full) {
        showError(
          'Your comment settings could not be read yet. Try again in a moment.'
        );
        return;
      }
      now = full;
    }
    thread.setModeration(change(now));
  };

  // The author's address: no tip button on another name of your own account.
  useEffect(() => {
    setAuthorAddress(null);
    if (!publisher || isGroup) return;
    let alive = true;
    nameOwner(publisher).then((address) => alive && setAuthorAddress(address));
    return () => {
      alive = false;
    };
  }, [publisher, isGroup]);

  // A tip goes with a top-level comment only, never on your own article.
  const canTip =
    !!myName &&
    !isGroup &&
    !thread.canModerate &&
    !!authorAddress &&
    authorAddress !== auth?.address;

  const tipWithComment = useCallback(
    (text: string) =>
      new Promise<boolean>((resolve) => {
        tipDone.current?.(false);
        tipDone.current = resolve;
        setTipText(text);
      }),
    []
  );

  // Your paid tips whose comment isn't out yet, unless it is on its way.
  const unpublished = useMemo(
    () =>
      thread.S
        ? ownTips.filter(
            (tip) =>
              tip.sender === auth?.address &&
              tip.author.toLowerCase() === publisher.toLowerCase() &&
              tip.tipComment &&
              !tip.tipComment.published &&
              !thread.pendingStates.has(
                commentIdentifier(thread.S!, '0', tip.tipComment.C)
              )
          )
        : [],
    [ownTips, thread.S, thread.pendingStates, auth?.address, publisher]
  );

  /**
   * What deleting a comment does to its tip: it stays on the article only
   * when a tip record for the same payment is out. Without one (the record
   * failed, or another app wrote the comment alone), it goes with the comment.
   */
  const deleteText = (node: Tqc1Node | null) => {
    const plain = "It can't be undone.";
    if (!node?.tip) return plain;
    const checked = tips.tips.get(node.identifier);
    const own = readBodyTip(thread.bodies.get(bodyKey(node)));
    const signature =
      checked?.state === 'ok'
        ? checked.signature
        : thread.pendingStates.has(node.identifier) &&
            own &&
            tipsAgree(node.tip, own)
          ? own.signature
          : '';
    // Its tip doesn't show (not checked, or it failed): nothing changes.
    if (!signature) return plain;
    const recorded =
      (peekArticleTips(identifier, publisher) ?? []).some(
        (record) => record.signature === signature
      ) ||
      ownTips.some(
        (tip) => tip.signature === signature && !!tip.recordPublished
      );
    return recorded
      ? "Your tip stays on the article. The comment can't be brought back."
      : "Your tip will no longer show on the article. The comment can't be brought back.";
  };

  const reply = useCallback(
    (node: Tqc1Node, text: string) => thread.post(text, node),
    [thread]
  );

  const ctx: CommentContext = {
    publisher,
    articleIdentifier: identifier,
    myName,
    bodies: thread.bodies,
    pendingStates: thread.pendingStates,
    tips,
    locked: !!tree?.locked,
    pinned: new Set(tree?.pinned || []),
    knownNames,
    replyingTo,
    setReplyingTo,
    expanded,
    expand: (C) => setExpanded((prev) => new Set([...prev, C])),
    glowC,
    reveal: focus,
    reply,
    edit: thread.edit,
    askDelete: setToDelete,
    moderate: thread.canModerate
      ? {
          togglePin: (node) =>
            moderate((now) => ({
              ...now,
              // One pinned comment: pinning another replaces it.
              pinned: now.pinned.includes(node.C) ? [] : [node.C],
            })),
          toggleHide: (node) =>
            moderate((now) => ({
              ...now,
              hidden: now.hidden.includes(node.C)
                ? now.hidden.filter((C) => C !== node.C)
                : [...now.hidden, node.C],
            })),
        }
      : null,
  };

  if (isGroup) {
    return (
      <Box
        id="comments"
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          mt: 2,
          color: 'text.secondary',
        }}
      >
        <LockIcon fontSize="small" />
        <Typography variant="body2" color="text.secondary">
          Comments are off for subscriber-only posts: comments on Qortal are
          public.
        </Typography>
      </Box>
    );
  }

  const count = tree?.count ?? 0;

  return (
    <Box
      id="comments"
      component="section"
      aria-label={articleTitle ? `Comments on ${articleTitle}` : 'Comments'}
      sx={{ maxWidth: 720, mx: 'auto', mt: 2 }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 1,
          mb: 2,
        }}
      >
        <Typography variant="h5" fontWeight={600}>
          Comments{tree ? ` (${count})` : ''}
        </Typography>
        <ToggleButtonGroup
          size="small"
          exclusive
          value={order}
          onChange={(_, value: Order | null) => {
            if (!value) return;
            setOrder(value);
            try {
              localStorage.setItem(ORDER_KEY, value);
            } catch {
              // Storage can be off: the order then lasts for this visit.
            }
          }}
          aria-label="Comment order"
        >
          <ToggleButton value="newest" sx={{ textTransform: 'none', px: 1.5 }}>
            Newest
          </ToggleButton>
          <ToggleButton value="oldest" sx={{ textTransform: 'none', px: 1.5 }}>
            Oldest
          </ToggleButton>
        </ToggleButtonGroup>
      </Box>

      <Box sx={{ mb: 3 }}>
        {tree?.locked ? (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Typography variant="body2" color="text.secondary">
              The author closed comments.
            </Typography>
            {thread.canModerate && (
              <Button
                size="small"
                sx={{ textTransform: 'none' }}
                onClick={() => moderate((now) => ({ ...now, locked: false }))}
              >
                Reopen
              </Button>
            )}
          </Box>
        ) : (
          <CommentComposer
            // The thread key comes a moment later: mount again to read its draft.
            key={thread.S ?? 'none'}
            draftKey={thread.S}
            knownNames={knownNames}
            onSubmit={(text) => thread.post(text, null)}
            onTip={canTip ? tipWithComment : undefined}
            tipTo={publisher}
          />
        )}
        {thread.canModerate && tree && !tree.locked && (
          <Button
            size="small"
            sx={{ textTransform: 'none', mt: 1, color: 'text.secondary' }}
            onClick={() => moderate((now) => ({ ...now, locked: true }))}
          >
            Close comments
          </Button>
        )}
        {(thread.owedSubject || finishing) && (
          <Button
            size="small"
            onClick={finishComment}
            // Not disabled: a disabled button would drop keyboard focus.
            aria-disabled={finishing}
            startIcon={
              finishing ? <CircularProgress size={14} color="inherit" /> : null
            }
            sx={{ textTransform: 'none', mt: 1 }}
          >
            Finish publishing my comment
          </Button>
        )}
      </Box>

      {status === 'error' && !tree && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 2 }}>
          <Typography variant="body2" color="text.secondary">
            Comments could not be loaded.
          </Typography>
          <Button
            size="small"
            variant="outlined"
            sx={{ textTransform: 'none' }}
            onClick={() => thread.refresh(true)}
          >
            Retry
          </Button>
        </Box>
      )}

      {(status === 'loading' || status === 'idle') && !tree && (
        <Box>
          {[0, 1, 2].map((i) => (
            <Box key={i} sx={{ display: 'flex', gap: 1.5, py: 1.5 }}>
              <Skeleton variant="circular" width={32} height={32} />
              <Box sx={{ flex: 1 }}>
                <Skeleton width="30%" />
                <Skeleton width="85%" />
              </Box>
            </Box>
          ))}
        </Box>
      )}

      {unpublished.map((tip) => (
        <UnpublishedTipComment
          key={tip.key}
          tip={tip}
          glowing={!!tip.tipComment && glowC === tip.tipComment.C}
        />
      ))}

      {tree &&
        pinnedNodes.length === 0 &&
        rest.length === 0 &&
        unpublished.length === 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
            No comments yet. Start the conversation.
          </Typography>
        )}

      {pinnedNodes.map((node) => {
        const isReply = !tree?.comments.includes(node);
        return (
          <CommentItem
            key={`pinned-${node.identifier}`}
            node={node}
            depth={0}
            parentName={isReply ? tree?.byC.get(node.P)?.name : undefined}
            pinnedCopy={isReply}
            ctx={ctx}
          />
        );
      })}

      {rest.slice(0, limit).map((node) => (
        <CommentItem key={node.identifier} node={node} depth={0} ctx={ctx} />
      ))}

      {rest.length > limit && (
        <Button
          size="small"
          sx={{ textTransform: 'none', mt: 1 }}
          onClick={() => setLimit((n) => n + PAGE_SIZE)}
        >
          Show more
        </Button>
      )}

      <Dialog
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>Delete this comment?</DialogTitle>
        <DialogContent>
          <DialogContentText>{deleteText(toDelete)}</DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setToDelete(null)}>Cancel</Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => {
              const node = toDelete;
              setToDelete(null);
              if (node) thread.remove(node);
            }}
          >
            Delete
          </Button>
        </DialogActions>
      </Dialog>

      {canTip && (
        <TipDialog
          open={tipText !== null}
          name={publisher}
          articleIdentifier={identifier}
          allowComment
          initialComment={tipText ?? ''}
          knownNames={knownNames}
          knownThread={
            tree
              ? { hasSubjectRecord: tree.hasSubjectRecord, locked: tree.locked }
              : null
          }
          onClose={(sent) => {
            setTipText(null);
            tipDone.current?.(sent);
            tipDone.current = null;
          }}
        />
      )}
    </Box>
  );
}
