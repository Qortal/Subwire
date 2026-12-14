import { useEffect, useState } from 'react';
import {
  articleThreadKey,
  recountThread,
  requestCommentCount,
  type CountedArticle,
} from '../utils/tqc1Counts';
import { onThreadChange } from '../utils/tqc1Qdn';

/**
 * An article's comment count, or null while unknown. Pass null for group
 * articles: their comments are off. Cards mounted together share one search;
 * `thread` asks with the thread's own search instead (the article page,
 * which loads that thread anyway).
 */
export function useCommentCount(
  article: CountedArticle | null,
  { thread = false }: { thread?: boolean } = {}
): number | null {
  const name = article?.name;
  const identifier = article?.identifier;
  const created = article?.created;
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    setCount(null);
    if (!name || !identifier) return;
    let alive = true;
    let S: string | null = null;
    const show = (value: number) => {
      if (alive) setCount(value);
    };
    requestCommentCount({ name, identifier, created }, { thread })
      .then(show)
      .catch(() => show(0));
    articleThreadKey({ name, identifier }).then((key) => {
      S = key;
    });
    const off = onThreadChange((changed) => {
      if (changed === S) {
        recountThread(changed)
          .then(show)
          .catch(() => {});
      }
    });
    return () => {
      alive = false;
      off();
    };
  }, [name, identifier, created, thread]);

  return article ? count : null;
}
