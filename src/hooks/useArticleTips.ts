import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useGlobal } from 'qapp-core';
import {
  getOwnTips,
  groupTippers,
  loadArticleTips,
  mergeTips,
  peekArticleTips,
  settleOwnTips,
  subscribeOwnTips,
  tipHashFn,
  type OwnTip,
  type TipRecord,
  type Tipper,
} from '../utils/tipQdn';

const NONE: TipRecord[] = [];

export interface ArticleTips {
  tippers: Tipper[];
  /** QORT in all, your own unseen tips included. */
  total: number;
  /** Your own tips whose record didn't go out (kept for a day). */
  unrecorded: OwnTip[];
  /** Your own tips whose record is being published. */
  recording: boolean;
}

/** Who tipped an article and how much, with your own new tips at once. */
export function useArticleTips(
  article: string | undefined,
  author: string | undefined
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
        settleOwnTips(article, records);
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

  const remote = loaded?.key === key ? loaded.records : undefined;

  return useMemo(() => {
    const authorKey = author?.toLowerCase();
    // Only the signed-in account's tips: another's can't be retried here.
    const ownForAuthor = own.filter(
      (tip) => tip.sender === address && tip.author.toLowerCase() === authorKey
    );
    const { records, pending } = mergeTips(remote ?? [], ownForAuthor);
    const tippers = groupTippers(records, pending);
    const total =
      Math.round(tippers.reduce((sum, t) => sum + t.total, 0) * 1e8) / 1e8;
    return {
      tippers,
      total,
      unrecorded: ownForAuthor.filter((tip) => tip.status === 'unrecorded'),
      recording: ownForAuthor.some((tip) => tip.status === 'recording'),
    };
  }, [remote, own, author, address]);
}
