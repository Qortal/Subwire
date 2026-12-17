import { SLOW_LOAD_MS } from '../hooks/useSlowLoad';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

// qapp-core's default size limit for list items (useResources).
const LIST_MAX_RESOURCE_SIZE = 5242880;

// A check search that takes longer than this counts as failed, so the list
// never waits on the check for good. Shorter than the slow-load notice.
const CHECK_TIMEOUT_MS = Math.min(10000, SLOW_LOAD_MS);

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Search timed out')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

interface SearchSource {
  service?: string;
  identifier?: string;
  [key: string]: unknown;
}

/**
 * qapp-core's resource lists treat a failed search the same as an empty one.
 * Run a small search for each source again: if any of them fails, or finds
 * something the list didn't show, the empty list was a failure, not "no
 * results". A search that doesn't answer in time also counts as failed.
 * Returns true when the list should offer a Retry.
 */
export async function didListSearchFail(
  sources: Array<SearchSource | undefined | null>
): Promise<boolean> {
  const usable = sources.filter(
    (source): source is SearchSource =>
      !!source?.service && !!source?.identifier
  );
  if (usable.length === 0) return false;

  const results = await Promise.allSettled(
    usable.map((source) =>
      withTimeout(
        qortalRequest({
          action: 'SEARCH_QDN_RESOURCES',
          mode: 'ALL',
          ...source,
          limit: 5,
          reverse: true,
          excludeBlocked: true,
        }),
        CHECK_TIMEOUT_MS
      )
    )
  );

  return results.some((result) => {
    if (result.status === 'rejected') return true;
    if (!Array.isArray(result.value)) return true;
    // Lists hide deleted resources ("RA==", 32 bytes) and very large ones.
    return result.value.some(
      (item: { size?: number } | null) =>
        !!item && item.size !== 32 && (item.size ?? 0) < LIST_MAX_RESOURCE_SIZE
    );
  });
}
