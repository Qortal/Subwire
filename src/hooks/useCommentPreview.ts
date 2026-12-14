import { useEffect, useMemo, useRef, useState } from 'react';
import {
  applyOwner,
  buildTree,
  lowerName,
  type Tqc1Node,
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
}

export interface CommentPreview {
  status: 'loading' | 'ready' | 'error';
  /** Comments in the thread (replies included), as the article page counts them. */
  count: number;
  /** Names that wrote those comments. */
  people: number;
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

/**
 * The thread from rows already here, with the author's hidden and pinned
 * comments applied. Null when the rows have expired, or when the author's
 * lists are only in their record's body, which must be read first.
 */
function treeFromCache(S: string, owner: string): Tqc1Tree | null {
  const rows = peekThreadRows(S);
  if (!rows) return null;
  const tree = buildTree(rows, S, { owner });
  return tree.ownerRowNeedingBody ? null : tree;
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

function summarize(tree: Tqc1Tree): Omit<CommentPreview, 'status'> {
  const written = flattenNodes(tree.comments).filter((node) => !node.deleted);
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
    people: new Set(written.map((node) => lowerName(node.name))).size,
    comments: picked.map((node) => {
      // A pinned reply stands alone on top: no replies, and whom it answers.
      const isReply = !topLevel.has(node);
      return {
        node,
        replies: isReply ? 0 : countReplies(node),
        pinned: pinned.has(node),
        parentName: isReply ? (tree.byC.get(node.P)?.name ?? null) : null,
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
    tree: Tqc1Tree | null;
  }>(() => {
    const tree = S ? treeFromCache(S, name) : null;
    return { S, status: tree ? 'ready' : 'loading', tree };
  });
  // The first render may already have shown the cached thread.
  const shownFromCache = useRef(state.status === 'ready' ? S : null);

  useEffect(() => {
    if (S) return;
    let active = true;
    warmThreadKey({ name, identifier }).then((threadKey) => {
      if (active && threadKey) setFound({ key, S: threadKey });
      else if (active) setState({ S: null, status: 'error', tree: null });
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
        let tree = buildTree(rows, S, { owner: name });
        if (tree.ownerRowNeedingBody) {
          const owner = await fetchOwnerBody(tree.ownerRowNeedingBody);
          if (owner) tree = applyOwner(tree, owner);
        }
        if (active) setState({ S, status: 'ready', tree });
      } catch (error) {
        console.error('Comments could not be loaded:', error);
        if (active) {
          setState((prev) =>
            prev.S === S && prev.tree
              ? prev
              : { S, status: 'error', tree: null }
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
  const tree = current?.tree ?? null;
  const summary = useMemo(() => (tree ? summarize(tree) : null), [tree]);

  return {
    status: current?.status ?? 'loading',
    count: summary?.count ?? 0,
    people: summary?.people ?? 0,
    comments: summary?.comments ?? [],
  };
}
