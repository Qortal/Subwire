import { SERVICE_DOCUMENT } from '../constants/qdn';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

interface SearchResult {
  identifier?: string;
  size?: number;
}

// One search per type looks at this many of the newest group publications.
// Results are metadata only, so this stays small.
const PROBE_LIMIT = 100;
// Same limits qapp-core's lists use: deleted resources are 32 bytes, and
// anything over 5 MB is left out of lists.
const DELETED_RESOURCE_SIZE = 32;
const MAX_RESOURCE_SIZE = 5 * 1024 * 1024;
// Matches qapp-core's search cache, so a cached Discover list and these
// prefixes expire together.
const CACHE_MS = 5 * 60 * 1000;

const cache = new Map<string, { expiry: number; result: Promise<string[]> }>();

// Group identifiers look like <app>-<h(label,6)>-<h(groupId,6)>-<parent>-<id>-v1,
// and each group's search prefix is <app>-<h(label,6)>-<h(groupId,6)>-.
// The label hash comes before the group hash, so every group shares
// <app>-<h(label,6)>-.
const segmentsOf = (identifier: string) => identifier.split('-');

const sharedPrefixOf = (groupPrefix: string) =>
  `${segmentsOf(groupPrefix).slice(0, 2).join('-')}-`;

const groupHashOf = (identifier: string) => segmentsOf(identifier)[2] || '';

const isListable = (
  item: unknown
): item is SearchResult & { identifier: string } => {
  if (!item || typeof item !== 'object') return false;
  const { identifier, size } = item as SearchResult;
  if (typeof identifier !== 'string' || !identifier) return false;
  return (
    typeof size !== 'number' ||
    (size !== DELETED_RESOURCE_SIZE && size < MAX_RESOURCE_SIZE)
  );
};

interface ProbeResult {
  prefixes: string[];
  // True when the probe found too many results to tell which groups have
  // publications, so every group's prefix is kept
  tooMany: boolean;
}

async function findPrefixesWithContent(
  groupPrefixes: string[],
  names: string[]
): Promise<ProbeResult> {
  const response = await qortalRequest({
    action: 'SEARCH_QDN_RESOURCES',
    service: SERVICE_DOCUMENT,
    identifier: sharedPrefixOf(groupPrefixes[0]),
    prefix: true,
    names,
    exactMatchNames: true,
    mode: 'ALL',
    excludeBlocked: true,
    reverse: true,
    limit: PROBE_LIMIT,
  });

  // Unknown answer, or more results than one search shows: keep one search
  // per group so nothing is missed.
  if (!Array.isArray(response)) {
    return { prefixes: groupPrefixes, tooMany: false };
  }
  if (response.length >= PROBE_LIMIT) {
    return { prefixes: groupPrefixes, tooMany: true };
  }

  const groupHashesWithContent = new Set(
    response.filter(isListable).map((item) => groupHashOf(item.identifier))
  );

  // Search only the user's groups that have publications. The shared prefix
  // isn't used for the feed itself: it would also return the owners' other
  // groups, and nothing in the list filters those out.
  return {
    prefixes: groupPrefixes.filter((prefix) =>
      groupHashesWithContent.has(groupHashOf(prefix))
    ),
    tooMany: false,
  };
}

/**
 * Narrows the per-group search prefixes of one type (articles or episodes) to
 * the groups the owners have published to: often none, so the feed skips
 * those searches. Costs one search, cached for 5 minutes, instead of one
 * search per group. If that search fails, every group's prefix is kept; if
 * it finds too many results to tell, every prefix is kept for the session.
 * Never rejects.
 */
export function narrowGroupPrefixes(
  groupPrefixes: string[],
  names: string[]
): Promise<string[]> {
  if (groupPrefixes.length === 0 || names.length === 0) {
    return Promise.resolve([]);
  }

  const key = JSON.stringify([groupPrefixes, [...names].sort()]);
  const cached = cache.get(key);
  if (cached && cached.expiry > Date.now()) return cached.result;

  const result: Promise<string[]> = findPrefixesWithContent(
    groupPrefixes,
    names
  ).then(
    ({ prefixes, tooMany }) => {
      // Narrowing can't help here, so don't probe again this session: one
      // search per group is always correct.
      if (tooMany) cache.set(key, { expiry: Infinity, result });
      return prefixes;
    },
    (error) => {
      console.error('Failed to search group publications:', error);
      return groupPrefixes;
    }
  );
  cache.set(key, { expiry: Date.now() + CACHE_MS, result });
  return result;
}
