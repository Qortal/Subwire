import type { QortalMetadata } from 'qapp-core';
import type { IndexedPublication, SearchIndexSnapshot } from './searchIndex';

/** What a writer's publications got from other readers. */
export interface WriterLikes {
  /** Likes in all: one per reader and publication. */
  likes: number;
  /** Different readers among them. */
  readers: number;
}

/** The likes on each publication, by its identifier (see loadArticleLikes). */
export type LikesByPublication = Map<string, QortalMetadata[]>;

const nameKey = (name: string) => name.trim().toLowerCase();

/**
 * The likes on these publications from readers other than their writer: a
 * writer's own likes don't count, as in Trending.
 */
export function countLikes(
  publications: readonly IndexedPublication[],
  likes: LikesByPublication
): WriterLikes {
  const readers = new Set<string>();
  let total = 0;
  for (const publication of publications) {
    const writer = nameKey(publication.name);
    const counted = new Set<string>();
    for (const like of likes.get(publication.identifier) ?? []) {
      const reader = like.name ? nameKey(like.name) : '';
      if (!reader || reader === writer || counted.has(reader)) continue;
      counted.add(reader);
      readers.add(reader);
      total += 1;
    }
  }
  return { likes: total, readers: readers.size };
}

/** Every writer's likes, keyed like the index's writers (by folded name). */
export function likesByWriter(
  snapshot: SearchIndexSnapshot,
  likes: LikesByPublication
): Map<string, WriterLikes> {
  const byWriter = new Map<string, IndexedPublication[]>();
  for (const row of snapshot.rows) {
    const rows = byWriter.get(row.fName);
    if (rows) rows.push(row);
    else byWriter.set(row.fName, [row]);
  }
  return new Map(
    [...byWriter].map(([key, rows]) => [key, countLikes(rows, likes)])
  );
}
