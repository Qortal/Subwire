import type { QortalMetadata, useGlobal } from 'qapp-core';
import {
  ENTITY_EPISODE,
  ENTITY_ROOT,
  GROUP_PRIVATE_ARTICLE,
  GROUP_PRIVATE_EPISODE,
  type Article,
} from './articleQdn';
import { SERVICE_DOCUMENT } from '../constants/qdn';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

type GlobalContext = ReturnType<typeof useGlobal>;

// Core can keep listing a deleted resource for a while, until the RA== overwrite
// lands. Remember what was deleted here so a reload of the page doesn't bring it
// back in the meantime.
const DELETED_TTL_MS = 5 * 60 * 1000;
const recentlyDeleted = new Map<string, number>();

const deletedKey = (name: string, identifier: string) =>
  `${name}/${identifier}`;

export const markPublicationDeleted = (metadata: QortalMetadata) => {
  recentlyDeleted.set(
    deletedKey(metadata.name, metadata.identifier),
    Date.now()
  );
};

const isRecentlyDeleted = (metadata: QortalMetadata) => {
  const key = deletedKey(metadata.name, metadata.identifier);
  const deletedAt = recentlyDeleted.get(key);
  if (!deletedAt) return false;
  if (Date.now() - deletedAt > DELETED_TTL_MS) {
    recentlyDeleted.delete(key);
    return false;
  }
  // A newer publish under the same identifier is a real resource again
  return (metadata.updated || metadata.created || 0) <= deletedAt;
};

/**
 * Fetch the author's publications other than public essays: public episodes,
 * plus group essays and episodes for the group attached to their profile.
 * Never throws: a prefix that fails to load is logged and skipped.
 */
export async function fetchMoreMyPublications(
  lists: GlobalContext['lists'],
  identifierOperations: GlobalContext['identifierOperations'],
  name: string,
  groupId?: number
): Promise<QortalMetadata[]> {
  const prefixRequests: Promise<string | null>[] = [
    identifierOperations.buildSearchPrefix(ENTITY_EPISODE, ENTITY_ROOT),
  ];
  if (groupId) {
    prefixRequests.push(
      identifierOperations.buildSearchPrefix(
        groupId.toString(),
        '',
        GROUP_PRIVATE_ARTICLE
      ),
      identifierOperations.buildSearchPrefix(
        groupId.toString(),
        '',
        GROUP_PRIVATE_EPISODE
      )
    );
  }

  const results = await Promise.all(
    prefixRequests.map(async (prefixRequest) => {
      try {
        const prefix = await prefixRequest;
        if (!prefix) return [];
        return await lists.fetchResourcesResultsOnly({
          identifier: prefix,
          service: SERVICE_DOCUMENT,
          name,
          limit: 0,
          prefix: true,
          exactMatchNames: true,
        });
      } catch (error) {
        console.error('Error fetching publications:', error);
        return [];
      }
    })
  );

  return results.flat();
}

/** Merge search results into one list, without duplicates, newest first. */
export function mergeNewestFirst(
  ...resourceLists: QortalMetadata[][]
): QortalMetadata[] {
  const byKey = new Map<string, QortalMetadata>();
  for (const resource of resourceLists.flat()) {
    if (!resource?.identifier || isRecentlyDeleted(resource)) continue;
    byKey.set(deletedKey(resource.name, resource.identifier), resource);
  }
  return [...byKey.values()].sort(
    (a, b) => (b.created || 0) - (a.created || 0)
  );
}

const LOAD_TIMEOUT_MS = 15 * 1000;

/**
 * Load an article's JSON, or null when it can't be read in time (for example
 * when no peer has the data). Then only the article itself can be deleted.
 */
export async function loadArticleJson(
  metadata: QortalMetadata
): Promise<Article | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const response = await Promise.race([
      qortalRequest({
        action: 'FETCH_QDN_RESOURCE',
        name: metadata.name,
        service: metadata.service,
        identifier: metadata.identifier,
      }),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), LOAD_TIMEOUT_MS);
      }),
    ]);
    if (!response || typeof response !== 'object' || 'error' in response) {
      return null;
    }
    return response as Article;
  } catch (error) {
    console.error('Error loading article:', error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
