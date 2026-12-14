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

const isListable = (item: SearchResult) =>
  typeof item.size !== 'number' ||
  (item.size !== DELETED_RESOURCE_SIZE && item.size < MAX_RESOURCE_SIZE);

async function findPrefixesWithContent(
  groupPrefixes: string[],
  names: string[]
): Promise<string[]> {
  const sharedPrefix = sharedPrefixOf(groupPrefixes[0]);
  const prefixByGroupHash = new Map(
    groupPrefixes.map((prefix) => [groupHashOf(prefix), prefix])
  );

  let response: unknown;
  try {
    response = await qortalRequest({
      action: 'SEARCH_QDN_RESOURCES',
      service: SERVICE_DOCUMENT,
      identifier: sharedPrefix,
      prefix: true,
      names,
      exactMatchNames: true,
      mode: 'ALL',
      excludeBlocked: true,
      reverse: true,
      limit: PROBE_LIMIT,
    });
  } catch (error) {
    console.error('Failed to search group publications:', error);
    return groupPrefixes;
  }

  // Unknown answer, or more results than one search shows: keep one search
  // per group so nothing is missed.
  if (!Array.isArray(response) || response.length >= PROBE_LIMIT) {
    return groupPrefixes;
  }

  const groupHashesWithContent = new Set(
    (response as SearchResult[])
      .filter((item) => item.identifier && isListable(item))
      .map((item) => groupHashOf(item.identifier as string))
  );

  const memberPrefixesWithContent = groupPrefixes.filter((prefix) =>
    groupHashesWithContent.has(groupHashOf(prefix))
  );

  // Every result is in one of the user's groups: a single search with the
  // shared prefix finds the same publications.
  const onlyMemberContent = Array.from(groupHashesWithContent).every((hash) =>
    prefixByGroupHash.has(hash)
  );
  if (onlyMemberContent && memberPrefixesWithContent.length > 1) {
    return [sharedPrefix];
  }

  // Otherwise search only the user's groups that have publications.
  return memberPrefixesWithContent;
}

/**
 * Narrows the per-group search prefixes of one type (articles or episodes) to
 * the searches that can return anything: none when the group owners haven't
 * published to any of the user's groups, the one group's prefix, or the
 * shared prefix when every publication found is in one of the user's groups.
 * Costs one search, cached for the session, instead of one search per group.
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

  const result = findPrefixesWithContent(groupPrefixes, names);
  cache.set(key, { expiry: Date.now() + CACHE_MS, result });
  return result;
}
