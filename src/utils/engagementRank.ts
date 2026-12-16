/**
 * Ranks publications by how readers respond to them. Pure functions: the
 * counts come from the like and comment searches the cards already share.
 *
 * Kept simple and hard to game:
 * - a reader counts once per publication, however often they comment;
 * - the author's own likes and comments don't count;
 * - deleted comments and comments the author hid don't count.
 */

export type RankMode = 'trending' | 'liked' | 'commented';

export interface Engagement {
  /** Different readers, not the author, who like the publication */
  likers: number;
  /** Different readers, not the author, who commented on it */
  commenters: number;
  /** Their comments that are still shown */
  comments: number;
}

export interface Rankable extends Engagement {
  name: string;
  identifier: string;
  created: number;
}

export const NO_ENGAGEMENT: Engagement = {
  likers: 0,
  commenters: 0,
  comments: 0,
};

/** Trending looks this many days back, further while too few qualify. */
export const TRENDING_WINDOWS_DAYS = [14, 30, 90] as const;
/** Widen the trending window until this many publications qualify. */
export const TRENDING_MIN = 6;
/** Publications per author before others get their turn. */
export const PER_AUTHOR = 2;
/** A comment says more than a like. */
export const COMMENTER_WEIGHT = 2;
/** How fast trending fades with age (Hacker News uses 1.8). */
export const AGE_GRAVITY = 1.3;

const DAY_MS = 24 * 60 * 60 * 1000;

const nameKey = (name: string) => name.trim().toLowerCase();

/** Readers who like a publication, once each, leaving out its author. */
export function countLikers(likerNames: Iterable<string>, author: string) {
  const authorKey = nameKey(author);
  const readers = new Set<string>();
  for (const name of likerNames) {
    const key = nameKey(name);
    if (key && key !== authorKey) readers.add(key);
  }
  return readers.size;
}

export interface CountedComment {
  name: string;
  deleted: boolean;
  hiddenByOwner: boolean;
}

/**
 * Readers who commented, once each, and their comments. Leaves out the
 * author's comments, deleted ones and those the author hid.
 */
export function countCommenters(
  comments: Iterable<CountedComment>,
  author: string
): Pick<Engagement, 'commenters' | 'comments'> {
  const authorKey = nameKey(author);
  const readers = new Set<string>();
  let count = 0;
  for (const comment of comments) {
    if (comment.deleted || comment.hiddenByOwner) continue;
    const key = nameKey(comment.name);
    if (!key || key === authorKey) continue;
    readers.add(key);
    count += 1;
  }
  return { commenters: readers.size, comments: count };
}

export const hasEngagement = (item: Engagement) =>
  item.likers + item.commenters > 0;

export const ageInDays = (created: number, now: number) =>
  Math.max(0, now - created) / DAY_MS;

/** (likers + 2 × commenters) / (age in days + 1)^1.3 */
export function trendingScore(item: Engagement, ageDays: number) {
  return (
    (item.likers + COMMENTER_WEIGHT * item.commenters) /
    Math.pow(Math.max(0, ageDays) + 1, AGE_GRAVITY)
  );
}

/** Ties go to the newer publication; the identifier keeps the order stable. */
const newerFirst = (a: Rankable, b: Rankable) =>
  b.created - a.created || (a.identifier < b.identifier ? -1 : 1);

/** By readers who like it, then the newer. */
export function rankMostLiked<T extends Rankable>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => b.likers - a.likers || newerFirst(a, b));
}

/** By readers who commented, then comments, then the newer. */
export function rankMostCommented<T extends Rankable>(
  items: readonly T[]
): T[] {
  return [...items].sort(
    (a, b) =>
      b.commenters - a.commenters || b.comments - a.comments || newerFirst(a, b)
  );
}

/** At most `max` publications per author, in the order given. */
export function capPerAuthor<T extends Rankable>(
  items: readonly T[],
  max = PER_AUTHOR
): T[] {
  const perAuthor = new Map<string, number>();
  return items.filter((item) => {
    const key = nameKey(item.name);
    const count = perAuthor.get(key) ?? 0;
    perAuthor.set(key, count + 1);
    return count < max;
  });
}

/**
 * The same publications, but an author's third and later ones move after
 * everyone else's, so a long list starts as `capPerAuthor` does.
 */
export function spreadAuthors<T extends Rankable>(
  items: readonly T[],
  max = PER_AUTHOR
): T[] {
  const first = capPerAuthor(items, max);
  const kept = new Set(first);
  return [...first, ...items.filter((item) => !kept.has(item))];
}

export interface TrendingResult<T> {
  items: T[];
  /** The window that was used, in days */
  days: number;
}

/**
 * Publications with likes or comments from other readers in the last 14
 * days, by trending score. Looks back 30, then 90 days while fewer than six
 * would show with at most two per author. An author's third and later
 * publications follow everyone else's.
 */
export function rankTrending<T extends Rankable>(
  items: readonly T[],
  now: number
): TrendingResult<T> {
  const engaged = items.filter(hasEngagement);
  let days: number = TRENDING_WINDOWS_DAYS[0];
  let recent: T[] = [];
  for (days of TRENDING_WINDOWS_DAYS) {
    const since = now - days * DAY_MS;
    recent = engaged.filter((item) => item.created >= since);
    if (capPerAuthor(recent).length >= TRENDING_MIN) break;
  }
  const scores = new Map(
    recent.map((item) => [
      item,
      trendingScore(item, ageInDays(item.created, now)),
    ])
  );
  const ranked = [...recent].sort(
    (a, b) => (scores.get(b) ?? 0) - (scores.get(a) ?? 0) || newerFirst(a, b)
  );
  return { items: spreadAuthors(ranked), days };
}

/** The publications in this mode's order (trending leaves out the rest). */
export function rankPublications<T extends Rankable>(
  mode: RankMode,
  items: readonly T[],
  now: number
): TrendingResult<T> | { items: T[]; days: null } {
  if (mode === 'trending') return rankTrending(items, now);
  return {
    items: mode === 'liked' ? rankMostLiked(items) : rankMostCommented(items),
    days: null,
  };
}
