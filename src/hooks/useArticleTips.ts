import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useGlobal } from 'qapp-core';
import {
  getOwnTips,
  groupTippers,
  loadArticleTips,
  mergeTips,
  peekArticleTips,
  subscribeOwnTips,
  tipHashFn,
  type OwnTip,
  type TipRecord,
  type Tipper,
} from '../utils/tipQdn';

export interface ArticleTips {
  tippers: Tipper[];
  /** QORT in all, your own unseen tips included. */
  total: number;
  isLoading: boolean;
  /** Your own tips from this session whose record didn't go out. */
  unrecorded: OwnTip[];
  /** Your own tips whose record is being published. */
  recording: boolean;
}

/** Who tipped an article and how much, with your own new tips at once. */
export function useArticleTips(
  article: string | undefined,
  author: string | undefined
): ArticleTips {
  const { identifierOperations } = useGlobal();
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
    const cached = peekArticleTips(article, author);
    if (cached) setLoaded({ key, records: cached });
    loadArticleTips(article, author, tipHashFn(identifierOperations))
      .then((records) => {
        if (!cancelled) setLoaded({ key, records });
      })
      .catch((error) => {
        console.error('Could not load tips', error);
        if (!cancelled) setLoaded({ key, records: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [article, author, key, identifierOperations]);

  const remote = loaded?.key === key ? loaded.records : undefined;

  return useMemo(() => {
    const authorKey = author?.toLowerCase();
    const ownForAuthor = own.filter(
      (tip) => tip.author.toLowerCase() === authorKey
    );
    const { records, pending } = mergeTips(remote ?? [], ownForAuthor);
    const tippers = groupTippers(records, pending);
    const total =
      Math.round(tippers.reduce((sum, t) => sum + t.total, 0) * 1e8) / 1e8;
    return {
      tippers,
      total,
      isLoading: !remote,
      unrecorded: ownForAuthor.filter((tip) => tip.status === 'unrecorded'),
      recording: ownForAuthor.some((tip) => tip.status === 'recording'),
    };
  }, [remote, own, author]);
}
