import { useEffect, useMemo, useState } from 'react';
import { useAtomValue } from 'jotai';
import {
  groupArticleSearchPrefixesAtom,
  groupEpisodeSearchPrefixesAtom,
  groupOwnerPrimaryNamesAtom,
  isLoadingGroupOwnerNamesAtom,
} from '../state/global/profile';
import { narrowGroupPrefixes } from '../utils/groupFeedPrefixes';

export interface GroupFeedPrefixes {
  articlePrefixes: string[];
  episodePrefixes: string[];
}

/**
 * The group search prefixes the Discover feed needs, narrowed with one search
 * per type (run in parallel) instead of one search per group and type.
 * Returns null while the groups or the narrowing are still loading.
 * When `enabled` is false the prefixes are returned unchanged.
 */
export function useGroupFeedPrefixes(
  enabled: boolean
): GroupFeedPrefixes | null {
  const articlePrefixes = useAtomValue(groupArticleSearchPrefixesAtom);
  const episodePrefixes = useAtomValue(groupEpisodeSearchPrefixesAtom);
  const ownerNames = useAtomValue(groupOwnerPrimaryNamesAtom);
  const isLoadingOwnerNames = useAtomValue(isLoadingGroupOwnerNamesAtom);
  const [narrowed, setNarrowed] = useState<{
    key: string;
    prefixes: GroupFeedPrefixes;
  } | null>(null);

  const ready = !isLoadingOwnerNames && !!articlePrefixes && !!episodePrefixes;
  const key = ready
    ? JSON.stringify([articlePrefixes, episodePrefixes, ownerNames])
    : '';

  useEffect(() => {
    if (!enabled || !key || !articlePrefixes || !episodePrefixes) return;
    let cancelled = false;
    Promise.all([
      narrowGroupPrefixes(articlePrefixes, ownerNames),
      narrowGroupPrefixes(episodePrefixes, ownerNames),
    ]).then(([narrowedArticles, narrowedEpisodes]) => {
      if (cancelled) return;
      setNarrowed({
        key,
        prefixes: {
          articlePrefixes: narrowedArticles,
          episodePrefixes: narrowedEpisodes,
        },
      });
    });
    return () => {
      cancelled = true;
    };
    // key covers the prefixes and owner names
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key]);

  const unchanged = useMemo(
    () =>
      articlePrefixes && episodePrefixes
        ? { articlePrefixes, episodePrefixes }
        : null,
    [articlePrefixes, episodePrefixes]
  );

  if (!ready) return null;
  if (!enabled) return unchanged;
  return narrowed?.key === key ? narrowed.prefixes : null;
}
