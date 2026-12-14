import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useGlobal } from 'qapp-core';
import {
  articleThreadKey,
  getOwnTips,
  groupTippers,
  loadArticleTips,
  loadCommentTips,
  mergeCommentTips,
  mergeTips,
  peekArticleTips,
  settleOwnTips,
  settleTipSubjects,
  subscribeOwnTips,
  tipHashFn,
  type CommentTip,
  type OwnTip,
  type TipRecord,
  type Tipper,
} from '../utils/tipQdn';
import { onThreadChange } from '../utils/tqc1Qdn';

const NONE: TipRecord[] = [];
const NO_COMMENTS: CommentTip[] = [];
/** A payment not found yet is looked for again after this long. */
const RECHECK_MS = 60_000;

export interface ArticleTips {
  tippers: Tipper[];
  /** QORT in all, your own unseen tips included. */
  total: number;
  /** Your own tips whose record didn't go out (kept for a day). */
  unrecorded: OwnTip[];
  /** Your own tips whose record is being published. */
  recording: boolean;
}

/**
 * Who tipped an article and how much, with your own new tips at once.
 * withComments: also count the tips that came with comments in its thread
 * (one per payment, merged with its record).
 */
export function useArticleTips(
  article: string | undefined,
  author: string | undefined,
  withComments = false
): ArticleTips {
  const { auth, identifierOperations } = useGlobal();
  const address = auth?.address;
  const key = article && author ? `${author}\n${article}` : '';
  const [loaded, setLoaded] = useState<{
    key: string;
    records: TipRecord[];
  } | null>(() => {
    const cached = article && author && peekArticleTips(article, author);
    return cached ? { key, records: cached } : null;
  });

  const [commentTips, setCommentTips] = useState<{
    key: string;
    tips: CommentTip[];
  } | null>(null);

  const own = useSyncExternalStore(subscribeOwnTips, () =>
    article ? getOwnTips(article) : getOwnTips('')
  );

  useEffect(() => {
    if (!article || !author || !identifierOperations) return;
    let cancelled = false;
    // Same key and records: keep the state as it is, so no extra render.
    const show = (records: TipRecord[]) =>
      setLoaded((prev) =>
        prev?.key === key && prev.records === records ? prev : { key, records }
      );
    const cached = peekArticleTips(article, author);
    if (cached) show(cached);
    loadArticleTips(article, author, tipHashFn(identifierOperations))
      .then((records) => {
        settleOwnTips(article, records).catch(() => {});
        if (!cancelled) show(records);
      })
      .catch((error) => {
        console.error('Could not load tips', error);
        if (!cancelled) show(peekArticleTips(article, author) ?? NONE);
      });
    return () => {
      cancelled = true;
    };
  }, [article, author, key, identifierOperations]);

  // Tips that came with comments: one thread search, shared with the
  // comments below, and again whenever the thread changes here.
  useEffect(() => {
    if (!withComments || !article || !author) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let off: (() => void) | undefined;
    const hash = identifierOperations ? tipHashFn(identifierOperations) : null;
    const load = () => {
      clearTimeout(timer);
      loadCommentTips(article, author, hash)
        .then((tips) => {
          if (!alive) return;
          setCommentTips({ key, tips });
          settleOwnTips(article, peekArticleTips(article, author) ?? [], tips)
            .then(() => settleTipSubjects(article, author))
            .catch(() => {});
          if (tips.some((tip) => tip.state === 'checking')) {
            timer = setTimeout(load, RECHECK_MS);
          }
        })
        .catch((error) => console.error('Could not load comment tips', error));
    };
    load();
    articleThreadKey(article, author).then((S) => {
      if (!alive) return;
      off = onThreadChange((changed) => {
        if (changed === S) load();
      });
    });
    return () => {
      alive = false;
      clearTimeout(timer);
      off?.();
    };
  }, [withComments, article, author, key, identifierOperations]);

  const remote = loaded?.key === key ? loaded.records : undefined;
  const fromComments =
    commentTips?.key === key ? commentTips.tips : NO_COMMENTS;

  return useMemo(() => {
    const authorKey = author?.toLowerCase();
    // Only the signed-in account's tips: another's can't be retried here.
    const ownForAuthor = own.filter(
      (tip) => tip.sender === address && tip.author.toLowerCase() === authorKey
    );
    const checked =
      article && author && fromComments.length
        ? mergeCommentTips(remote ?? [], fromComments, article, author)
        : (remote ?? []);
    const { records, pending } = mergeTips(checked, ownForAuthor);
    const tippers = groupTippers(records, pending);
    const total =
      Math.round(tippers.reduce((sum, t) => sum + t.total, 0) * 1e8) / 1e8;
    return {
      tippers,
      total,
      unrecorded: ownForAuthor.filter((tip) => tip.status === 'unrecorded'),
      recording: ownForAuthor.some((tip) => tip.status === 'recording'),
    };
  }, [remote, fromComments, own, article, author, address]);
}
