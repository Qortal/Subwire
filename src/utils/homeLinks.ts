/**
 * Sent with a link to Home to open it at the publications list (Explore,
 * Trending's See all, old Discover links). Kept apart from Home's code, which
 * loads on demand.
 */
export const PUBLICATIONS_STATE = { scrollTo: 'publications' } as const;

/** Whether a link to Home asked for the publications list */
export const wantsPublications = (state: unknown) =>
  (state as { scrollTo?: unknown } | null)?.scrollTo ===
  PUBLICATIONS_STATE.scrollTo;
