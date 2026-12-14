import { useEffect, useMemo, useRef, useState } from 'react';
import {
  applyOwner,
  buildTree,
  lowerName,
  parseDescription,
  type Tqc1Node,
  type Tqc1Row,
  type Tqc1Tree,
} from '../utils/tqc1';
import { articleThreadKey } from '../utils/tqc1Counts';
import {
  fetchOwnerBody,
  fetchThreadRows,
  flattenNodes,
  onThreadChange,
  peekThreadRows,
} from '../utils/tqc1Qdn';

/** Top-level comments a preview shows. */
const SHOWN_COMMENTS = 3;

export interface PreviewArticle {
  /** The article's publisher: the thread's owner. */
  name: string;
  identifier: string;
}

export interface PreviewComment {
  node: Tqc1Node;
  /** Replies under it at any depth, deleted ones left out. */
  replies: number;
  /** Pinned by the article's author. */
  pinned: boolean;
  /** For a pinned reply, shown on its own: the name it answers. */
  parentName: string | null;
  /** Its description holds only the start of its text. */
  textCut: boolean;
}

export interface CommentPreview {
  status: 'loading' | 'ready' | 'error';
  /** Comments in the thread (replies included), as the article page counts them. */
  count: number;
  /**
   * Who wrote the comments the article page shows (not deleted ones or those
   * the author hid), newest first, each name once.
   */
  people: string[];
  /** The author's pinned comments first, then the newest top-level ones. */
  comments: PreviewComment[];
}

// Thread keys by article. A key never changes, so a preview opened again
// can read the thread at once.
const threadKeys = new Map<string, string>();
const pendingKeys = new Map<string, Promise<string | null>>();

const articleKey = (article: PreviewArticle) =>
  `${lowerName(article.name)}\n${article.identifier}`;

/**
 * Works out an article's thread key ahead of its preview (a local hash,
 * nothing fetched), so the comments the counts loaded show when it opens.
 */
export function warmThreadKey(article: PreviewArticle): Promise<string | null> {
  const key = articleKey(article);
  const known = threadKeys.get(key);
  if (known) return Promise.resolve(known);
  let promise = pendingKeys.get(key);
  if (!promise) {
    promise = articleThreadKey(article)
      .then((S) => {
        threadKeys.set(key, S);
        return S;
      })
      .catch(() => null)
      .finally(() => pendingKeys.delete(key));
    pendingKeys.set(key, promise);
  }
  return promise;
}

/** A thread as its preview reads it. */
interface Thread {
  tree: Tqc1Tree;
  /** Comments whose description holds only the start of their text. */
  cut: Set<string>;
}

const commentKey = ({
  name,
  identifier,
}: {
  name: string;
  identifier: string;
}) => `${name}\n${identifier}`;

/**
 * The tree, with the author's hidden and pinned comments applied, and which
 * texts go on in their bodies (`~+~`). A comment with an attachment needs
 * its body too, but its description may hold the whole text.
 */
function readThread(rows: Tqc1Row[], S: string, owner: string): Thread {
  const cut = new Set<string>();
  for (const row of rows) {
    if (parseDescription(row.metadata?.description)?.more) {
      cut.add(commentKey(row));
    }
  }
  return { tree: buildTree(rows, S, { owner }), cut };
}

/**
 * The thread from rows already here. Null when the rows have expired, or
 * when the author's lists are only in their record's body, which must be
 * read first.
 */
function threadFromCache(S: string, owner: string): Thread | null {
  const rows = peekThreadRows(S);
  if (!rows) return null;
  const thread = readThread(rows, S, owner);
  return thread.tree.ownerRowNeedingBody ? null : thread;
}

const countReplies = (node: Tqc1Node): number =>
  node.replies.reduce(
    (sum, reply) => sum + (reply.deleted ? 0 : 1) + countReplies(reply),
    0
  );

// Left out of a preview the way the article page leaves them out or folds
// them away: deleted comments and those the author hid.
const shows = (node: Tqc1Node | undefined): node is Tqc1Node =>
  !!node && !node.deleted && !node.hiddenByOwner;

function summarize({ tree, cut }: Thread): Omit<CommentPreview, 'status'> {
  const people: string[] = [];
  const named = new Set<string>();
  const newestFirst = flattenNodes(tree.comments)
    .filter(shows)
    .sort((a, b) => b.created - a.created);
  for (const node of newestFirst) {
    const key = lowerName(node.name);
    if (named.has(key)) continue;
    named.add(key);
    people.push(node.name);
  }
  const topLevel = new Set(tree.comments);
  // Every pinned comment first, in the author's order, as on the article
  // page (a pinned reply too), each once.
  const pinned = new Set(tree.pinned.map((C) => tree.byC.get(C)).filter(shows));
  // Comments come oldest first.
  const newest = tree.comments
    .filter((node) => shows(node) && !pinned.has(node))
    .reverse();
  const picked = [...pinned, ...newest].slice(0, SHOWN_COMMENTS);
  return {
    count: tree.count,
    people,
    comments: picked.map((node) => {
      // A pinned reply stands alone on top: no replies, and whom it answers.
      const isReply = !topLevel.has(node);
      return {
        node,
        replies: isReply ? 0 : countReplies(node),
        pinned: pinned.has(node),
        parentName: isReply ? (tree.byC.get(node.P)?.name ?? null) : null,
        textCut: cut.has(commentKey(node)),
      };
    }),
  };
}

/**
 * The newest comments of an article, for its card's preview. Reads the rows
 * the cards' batched count search left (peekThreadRows); only when they have
 * expired does it search the thread, once (fetchThreadRows caches it).
 */
export function useCommentPreview(article: PreviewArticle): CommentPreview {
  const { name, identifier } = article;
  const key = articleKey(article);
  const [found, setFound] = useState(() => ({
    key,
    S: threadKeys.get(key) ?? null,
  }));
  const S = found.key === key ? found.S : (threadKeys.get(key) ?? null);
  const [state, setState] = useState<{
    S: string | null;
    status: CommentPreview['status'];
    thread: Thread | null;
  }>(() => {
    const thread = S ? threadFromCache(S, name) : null;
    return { S, status: thread ? 'ready' : 'loading', thread };
  });
  // The first render may already have shown the cached thread.
  const shownFromCache = useRef(state.status === 'ready' ? S : null);

  useEffect(() => {
    if (S) return;
    let active = true;
    warmThreadKey({ name, identifier }).then((threadKey) => {
      if (active && threadKey) setFound({ key, S: threadKey });
      else if (active) setState({ S: null, status: 'error', thread: null });
    });
    return () => {
      active = false;
    };
  }, [S, key, name, identifier]);

  useEffect(() => {
    if (!S) return;
    let active = true;
    const load = async () => {
      try {
        const rows = peekThreadRows(S) ?? (await fetchThreadRows(S));
        const thread = readThread(rows, S, name);
        const ownerRow = thread.tree.ownerRowNeedingBody;
        if (ownerRow) {
          const owner = await fetchOwnerBody(ownerRow);
          if (owner) thread.tree = applyOwner(thread.tree, owner);
        }
        if (active) setState({ S, status: 'ready', thread });
      } catch (error) {
        console.error('Comments could not be loaded:', error);
        if (active) {
          setState((prev) =>
            prev.S === S && prev.thread
              ? prev
              : { S, status: 'error', thread: null }
          );
        }
      }
    };
    if (shownFromCache.current === S) shownFromCache.current = null;
    else load();
    // A comment published here, or a newer search, changes the thread.
    const off = onThreadChange((changed) => {
      if (changed === S) load();
    });
    return () => {
      active = false;
      off();
    };
  }, [S, name]);

  const current = state.S === S ? state : null;
  const thread = current?.thread ?? null;
  const summary = useMemo(() => (thread ? summarize(thread) : null), [thread]);

  return {
    status: current?.status ?? 'loading',
    count: summary?.count ?? 0,
    people: summary?.people ?? [],
    comments: summary?.comments ?? [],
  };
}
