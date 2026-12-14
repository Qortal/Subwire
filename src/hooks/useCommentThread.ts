import { useCallback, useEffect, useRef, useState } from 'react';
import { showError, useGlobal } from 'qapp-core';
import {
  applyOwner,
  buildTree,
  lowerName,
  ownerIdentifier,
  subjectIdentifier,
  threadKey,
  type OwnerSettings,
  type Tqc1Body,
  type Tqc1Node,
  type Tqc1Row,
  type Tqc1Tree,
} from '../utils/tqc1';
import {
  addPending,
  deleteComment,
  dropPending,
  editCommentText,
  fetchMissingBodies,
  fetchOwnerBody,
  fetchThreadRows,
  flattenNodes,
  forgetOwedSubjectRecord,
  listsSubjectRecord,
  markPending,
  onThreadChange,
  oweSubjectRecord,
  owedSubjectRecord,
  pendingEntry,
  pendingStates as readPendingStates,
  prepareComment,
  prepareOwnerRecord,
  prepareSubjectRecord,
  sendResourcesReportingFailures,
  type OwedSubjectRecord,
  type PendingState,
  type PreparedPublish,
} from '../utils/tqc1Qdn';
import { hashtagsOf, mentionsOf } from '../utils/commentText';

/** Core may not list a new comment for a few minutes: look again at these times. */
const FOLLOW_UPS_MS = [4, 12, 30, 60, 120, 180].map((s) => s * 1000);
const REFRESH_MS = 60_000;

export type ThreadStatus = 'idle' | 'loading' | 'ready' | 'error';

/** The key of a comment's body: a new version gets a new key. */
export const bodyKey = (node: Tqc1Node) =>
  `${node.name}|${node.identifier}|${node.updated ?? node.created}`;

const errorText = (error: unknown) => {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  const value = error as { error?: unknown; message?: unknown } | null;
  return String(value?.message ?? value?.error ?? '');
};

const SUBJECT_FAILED =
  "Your comment is published, but other apps can't tell yet which article it is on. Try again later.";

/** Hub's answer when the user said no: nothing to report. */
const wasDeclined = (error: unknown) =>
  /declin|reject|cancel/i.test(errorText(error));

export interface CommentThread {
  status: ThreadStatus;
  S: string | null;
  tree: Tqc1Tree | null;
  /**
   * Full bodies by bodyKey, for comments whose description is cut or that
   * carry a tip. null: fetched, but not a tqc1 body.
   */
  bodies: Map<string, Tqc1Body | null>;
  pendingStates: Map<string, PendingState>;
  refresh: (fresh?: boolean) => Promise<void>;
  post: (text: string, replyTo: Tqc1Node | null) => Promise<boolean>;
  edit: (node: Tqc1Node, text: string) => Promise<boolean>;
  remove: (node: Tqc1Node) => Promise<boolean>;
  /** True for the article's author, who can pin, hide and close. */
  canModerate: boolean;
  setModeration: (next: OwnerSettings) => Promise<boolean>;
  /** Your comment that went out without the thread's subject record. */
  owedSubject: OwedSubjectRecord | null;
  /** Sends that subject record, unless one is out by now. */
  finishSubjectRecord: () => Promise<boolean>;
}

/** One article's comment thread: loaded with one search, kept fresh, written optimistically. */
export function useCommentThread({
  subject,
  publisher,
  enabled,
}: {
  subject: string;
  publisher: string;
  enabled: boolean;
}): CommentThread {
  const { auth } = useGlobal();
  const myName = auth?.name || '';
  const [S, setS] = useState<string | null>(null);
  const [status, setStatus] = useState<ThreadStatus>('idle');
  const [tree, setTree] = useState<Tqc1Tree | null>(null);
  const [bodies, setBodies] = useState<Map<string, Tqc1Body | null>>(new Map());
  const [pending, setPending] = useState<Map<string, PendingState>>(new Map());
  const [owed, setOwed] = useState<OwedSubjectRecord | null>(null);
  const treeRef = useRef<Tqc1Tree | null>(null);
  const rowsRef = useRef<Tqc1Row[]>([]);
  const loadSeq = useRef(0);
  const followUps = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    let alive = true;
    setS(null);
    setTree(null);
    setOwed(null);
    treeRef.current = null;
    setStatus(enabled ? 'loading' : 'idle');
    if (enabled && subject) {
      threadKey(subject).then((key) => alive && setS(key));
    }
    return () => {
      alive = false;
    };
  }, [subject, enabled]);

  const load = useCallback(
    async (fresh: boolean) => {
      if (!S) return;
      const seq = ++loadSeq.current;
      try {
        const rows = await fetchThreadRows(S, { fresh });
        if (seq !== loadSeq.current) return;
        rowsRef.current = rows;
        const built = buildTree(rows, S, { owner: publisher });
        treeRef.current = built;
        setTree(built);
        setPending(readPendingStates(S));
        setStatus('ready');
        // A subject record your comment still owes: settled once any valid
        // one is out, or once that comment is deleted.
        const owedNow = owedSubjectRecord(S);
        if (owedNow) {
          if (
            built.byC.get(owedNow.C)?.deleted ||
            (await listsSubjectRecord(S, rows))
          ) {
            forgetOwedSubjectRecord(S);
          }
          if (seq !== loadSeq.current) return;
        }
        setOwed(owedSubjectRecord(S));
        const [found, owner] = await Promise.all([
          fetchMissingBodies(flattenNodes(built.comments)),
          built.ownerRowNeedingBody
            ? fetchOwnerBody(built.ownerRowNeedingBody)
            : Promise.resolve(null),
        ]);
        if (seq !== loadSeq.current) return;
        if (owner) {
          const withOwner = applyOwner(built, owner);
          treeRef.current = withOwner;
          setTree(withOwner);
        }
        if (found.size) {
          const byNode = new Map<string, Tqc1Body | null>();
          for (const node of flattenNodes(built.comments)) {
            const key = `${node.name}|${node.identifier}`;
            if (found.has(key)) byNode.set(bodyKey(node), found.get(key)!);
          }
          setBodies((prev) => new Map([...prev, ...byNode]));
        }
      } catch (error) {
        console.error('Comments could not be loaded:', error);
        if (seq === loadSeq.current && !treeRef.current) setStatus('error');
      }
    },
    [S, publisher]
  );

  // First load, changes made here, and a look every minute while visible.
  useEffect(() => {
    if (!S) return;
    load(true);
    const off = onThreadChange((changed) => {
      if (changed === S) load(false);
    });
    const tick = setInterval(() => {
      if (document.visibilityState === 'visible') load(true);
    }, REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') load(true);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      off();
      clearInterval(tick);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [S, load]);

  useEffect(
    () => () => {
      followUps.current.forEach(clearTimeout);
      followUps.current = [];
    },
    []
  );

  const followUp = useCallback(() => {
    followUps.current.forEach(clearTimeout);
    followUps.current = FOLLOW_UPS_MS.map((ms) =>
      setTimeout(() => load(true), ms)
    );
  }, [load]);

  /**
   * Shows the rows at once, sends, and takes back what Hub didn't publish.
   * The first row is what was asked for, the others go with it: null when
   * it failed, else the identifiers of the others that failed.
   */
  const send = useCallback(
    async (
      prepared: PreparedPublish,
      failMessage: string
    ): Promise<Set<string> | null> => {
      const previous = prepared.rows.map((row) =>
        pendingEntry(prepared.S, row.identifier)
      );
      const takeBack = (row: Tqc1Row, i: number) => {
        const before = previous[i];
        if (before) {
          addPending(prepared.S, before.row, before.state, before.unsure);
        } else {
          dropPending(prepared.S, row.identifier);
        }
      };
      for (const row of prepared.rows) {
        addPending(prepared.S, row, 'sending');
      }
      let failed: Set<string>;
      try {
        const answer = await sendResourcesReportingFailures(prepared.resources);
        failed = new Set(
          answer.failed.map((resource) => String(resource.identifier))
        );
      } catch (error) {
        prepared.rows.forEach(takeBack);
        if (!wasDeclined(error)) {
          console.error(failMessage, error);
          showError(errorText(error) || failMessage);
        }
        return null;
      }
      // Hub published some and not others: what went out shows.
      prepared.rows.forEach((row, i) => {
        if (failed.has(row.identifier)) takeBack(row, i);
        else markPending(prepared.S, row.identifier, 'syncing');
      });
      if (failed.size < prepared.rows.length) followUp();
      if (failed.has(prepared.rows[0]?.identifier)) {
        console.error(failMessage, [...failed]);
        showError(failMessage);
        return null;
      }
      return failed;
    },
    [followUp]
  );

  const post = useCallback(
    async (text: string, replyTo: Tqc1Node | null) => {
      if (!myName || !text.trim()) return false;
      try {
        // A valid subject record that is out: one still with Hub, or a
        // made-up one, doesn't spare this comment from sending its own.
        const key = await threadKey(subject);
        const rows =
          treeRef.current && key === S
            ? rowsRef.current
            : await fetchThreadRows(key);
        const hasSubjectRecord = await listsSubjectRecord(key, rows);
        const prepared = await prepareComment({
          subject,
          myName,
          text,
          parent: replyTo ? { C: replyTo.C, name: replyTo.name } : null,
          publisher,
          mentions: mentionsOf(text),
          tags: hashtagsOf(text),
          hasSubjectRecord,
        });
        const failed = await send(
          prepared,
          'Your comment could not be published.'
        );
        if (failed === null) return false;
        // The comment is out without its subject record: no error, it is
        // offered on its own.
        if (failed.has(subjectIdentifier(prepared.S))) {
          oweSubjectRecord(prepared.S, {
            name: myName,
            subject,
            C: prepared.C,
            since: Date.now(),
          });
          if (prepared.S === S) setOwed(owedSubjectRecord(prepared.S));
        }
        return true;
      } catch (error) {
        console.error(error);
        showError('Your comment could not be published.');
        return false;
      }
    },
    [myName, subject, publisher, S, send]
  );

  const edit = useCallback(
    async (node: Tqc1Node, text: string) => {
      if (!myName || !text.trim()) return false;
      try {
        const prepared = await editCommentText({
          myName,
          identifier: node.identifier,
          text,
          mentions: mentionsOf(text),
          tags: hashtagsOf(text),
        });
        return (
          (await send(prepared, 'Your changes could not be saved.')) !== null
        );
      } catch (error) {
        console.error(error);
        showError(errorText(error) || 'Your changes could not be saved.');
        return false;
      }
    },
    [myName, send]
  );

  const remove = useCallback(
    async (node: Tqc1Node) => {
      if (!myName) return false;
      try {
        const prepared = deleteComment({
          myName,
          identifier: node.identifier,
          created: node.created,
        });
        return (
          (await send(prepared, 'The comment could not be deleted.')) !== null
        );
      } catch (error) {
        console.error(error);
        showError('The comment could not be deleted.');
        return false;
      }
    },
    [myName, send]
  );

  const canModerate = !!myName && lowerName(myName) === lowerName(publisher);

  // The author's record: hidden and pinned comments, and a closed thread.
  const setModeration = useCallback(
    async (next: OwnerSettings) => {
      if (!canModerate || !S) return false;
      try {
        const existing = rowsRef.current.find(
          (row) =>
            row.identifier === ownerIdentifier(S) &&
            lowerName(row.name) === lowerName(myName)
        );
        const prepared = await prepareOwnerRecord({
          subject,
          myName,
          hidden: [...new Set(next.hidden)],
          pinned: next.pinned.slice(0, 1),
          locked: next.locked,
          created: existing?.created ?? null,
        });
        return (
          (await send(prepared, 'Your change could not be saved.')) !== null
        );
      } catch (error) {
        console.error(error);
        showError('Your change could not be saved.');
        return false;
      }
    },
    [canModerate, S, subject, myName, send]
  );

  const finishSubjectRecord = useCallback(async () => {
    const owedNow = S ? owedSubjectRecord(S) : null;
    if (!S || !owedNow || lowerName(owedNow.name) !== lowerName(myName)) {
      return false;
    }
    try {
      // Someone may have sent one since: then there is nothing to send.
      const rows = await fetchThreadRows(S, { fresh: true });
      if (!(await listsSubjectRecord(S, rows))) {
        const prepared = await prepareSubjectRecord({ subject, myName });
        if ((await send(prepared, SUBJECT_FAILED)) === null) return false;
      }
      forgetOwedSubjectRecord(S);
      setOwed(null);
      return true;
    } catch (error) {
      console.error(error);
      showError(SUBJECT_FAILED);
      return false;
    }
  }, [S, myName, subject, send]);

  const refresh = useCallback((fresh = true) => load(fresh), [load]);

  return {
    status,
    S,
    tree,
    bodies,
    pendingStates: pending,
    refresh,
    post,
    edit,
    remove,
    canModerate,
    setModeration,
    owedSubject:
      owed && lowerName(owed.name) === lowerName(myName) ? owed : null,
    finishSubjectRecord,
  };
}
