import { useEffect, useMemo, useState } from 'react';
import { useGlobal } from 'qapp-core';
import { useIndexLikes } from './useIndexLikes';
import { tipHashFn } from '../utils/tipQdn';
import { countLikes, type WriterLikes } from '../utils/writerLikes';
import { loadWriterTips, type WriterTips } from '../utils/writerTips';

type LoadState = 'loading' | 'ready' | 'failed';

export interface WriterSupport {
  /** The writer's publications on SubWire; null until the index is here. */
  publications: number | null;
  likes: WriterLikes | null;
  likesState: LoadState;
  tips: WriterTips | null;
  tipsState: LoadState;
}

const sameName = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * What a writer's publications got from readers: their likes (the writer's
 * own don't count) and the QORT tipped on them, as their pages count it.
 */
export function useWriterSupport(name: string | undefined): WriterSupport {
  const { identifierOperations } = useGlobal();
  const { snapshot, status, ensure, likes, isLoading } = useIndexLikes();
  // The writer's page can be the first one opened: it loads the index itself
  useEffect(() => {
    ensure();
  }, [ensure]);

  const publications = useMemo(
    () =>
      snapshot && name
        ? snapshot.rows.filter((row) => sameName(row.name, name))
        : null,
    [snapshot, name]
  );
  const liked = useMemo(
    () => (publications && likes ? countLikes(publications, likes) : null),
    [publications, likes]
  );

  // The writer and their publications: tips loaded for another are dropped
  const tipsKey = publications
    ? publications.map((publication) => publication.identifier).join('\n')
    : '';
  const [tips, setTips] = useState<{
    key: string;
    tips: WriterTips | null;
  } | null>(null);
  useEffect(() => {
    if (!publications || !identifierOperations) return;
    let active = true;
    loadWriterTips(publications, tipHashFn(identifierOperations))
      .catch((error) => {
        console.error('Could not load tips', error);
        return null;
      })
      .then((result) => {
        if (active) setTips({ key: tipsKey, tips: result });
      });
    return () => {
      active = false;
    };
  }, [publications, tipsKey, identifierOperations]);

  const indexFailed = !snapshot && status === 'error';
  const currentTips = publications && tips?.key === tipsKey ? tips : null;
  return {
    publications: publications ? publications.length : null,
    likes: liked,
    likesState: liked
      ? 'ready'
      : indexFailed || (snapshot && !isLoading)
        ? 'failed'
        : 'loading',
    tips: currentTips?.tips ?? null,
    tipsState: currentTips
      ? currentTips.tips
        ? 'ready'
        : 'failed'
      : indexFailed
        ? 'failed'
        : 'loading',
  };
}
