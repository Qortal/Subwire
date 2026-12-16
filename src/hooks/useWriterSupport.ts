import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useGlobal } from 'qapp-core';
import { useIndexLikes } from './useIndexLikes';
import {
  getOwnTips,
  mergeTips,
  settleOwnTips,
  subscribeOwnTips,
  tipHashFn,
  writerTipSubject,
  type OwnTip,
  type TipRecord,
} from '../utils/tipQdn';
import { countLikes, type WriterLikes } from '../utils/writerLikes';
import {
  loadWriterTips,
  summarizeTips,
  type WriterTips,
} from '../utils/writerTips';

type LoadState = 'loading' | 'ready' | 'failed';

export interface WriterSupport {
  /** The writer's publications on SubWire; null until the index is here. */
  publications: number | null;
  likes: WriterLikes | null;
  likesState: LoadState;
  /** With your own tips from their page at once, as on an article. */
  tips: WriterTips | null;
  tipsState: LoadState;
  /** Your tips from their page whose record didn't go out (kept a day). */
  unrecorded: OwnTip[];
  /** Your tips from their page whose record is being published. */
  recording: boolean;
}

const NO_OWN_TIPS: OwnTip[] = [];

const sameName = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * What a writer got from readers: the likes on their publications (their
 * own don't count), and the QORT tipped on them, as their pages count it,
 * and from the writer's own page.
 */
export function useWriterSupport(name: string | undefined): WriterSupport {
  const { auth, identifierOperations } = useGlobal();
  const address = auth?.address;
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

  // Tips sent from the writer's page are on their name
  const page = name ? writerTipSubject(name) : '';
  const own = useSyncExternalStore(subscribeOwnTips, () =>
    page ? getOwnTips(page) : NO_OWN_TIPS
  );

  // The writer and their publications: tips loaded for another are dropped
  const tipsKey = publications
    ? [page, ...publications.map((publication) => publication.identifier)].join(
        '\n'
      )
    : '';
  const [loaded, setLoaded] = useState<{
    key: string;
    tips: TipRecord[] | null;
  } | null>(null);
  useEffect(() => {
    if (!publications || !name || !identifierOperations) return;
    let active = true;
    loadWriterTips(name, publications, tipHashFn(identifierOperations))
      .then((tips) => {
        // Your tips found out after all no longer offer a retry
        settleOwnTips(writerTipSubject(name), tips).catch(() => {});
        return tips;
      })
      .catch((error) => {
        console.error('Could not load tips', error);
        return null;
      })
      .then((tips) => {
        if (active) setLoaded({ key: tipsKey, tips });
      });
    return () => {
      active = false;
    };
  }, [publications, name, tipsKey, identifierOperations]);

  // Only the signed-in account's tips: another's can't be retried here
  const ownHere = useMemo(
    () =>
      name
        ? own.filter(
            (tip) => tip.sender === address && sameName(tip.author, name)
          )
        : NO_OWN_TIPS,
    [own, address, name]
  );
  const current = publications && loaded?.key === tipsKey ? loaded : null;
  const tips = useMemo(
    () =>
      current?.tips
        ? summarizeTips(mergeTips(current.tips, ownHere).records)
        : null,
    [current, ownHere]
  );
  const unrecorded = useMemo(
    () => ownHere.filter((tip) => tip.status === 'unrecorded'),
    [ownHere]
  );

  const indexFailed = !snapshot && status === 'error';
  return {
    publications: publications ? publications.length : null,
    likes: liked,
    likesState: liked
      ? 'ready'
      : indexFailed || (snapshot && !isLoading)
        ? 'failed'
        : 'loading',
    tips,
    tipsState: current
      ? current.tips
        ? 'ready'
        : 'failed'
      : indexFailed
        ? 'failed'
        : 'loading',
    unrecorded,
    recording: ownHere.some((tip) => tip.status === 'recording'),
  };
}
