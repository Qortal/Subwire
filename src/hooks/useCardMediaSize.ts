import { useEffect, useState } from 'react';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

interface CardMedia {
  identifier: string;
  name?: string;
}

interface SearchResult {
  name?: string;
  identifier?: string;
  size?: number;
}

const QTUBE_METADATA_SUFFIX = '_metadata';

// Sizes already looked up, by service, name and identifier.
const sizeCache = new Map<string, Promise<number | undefined>>();

// Q-Tube videos keep their metadata DOCUMENT next to a VIDEO with the same
// identifier minus `_metadata`. Audio uses one identifier for the AUDIO file
// and its metadata DOCUMENT. Anything else has no file we can size cheaply.
function getFileResource(media: CardMedia, kind: 'VIDEO' | 'AUDIO') {
  if (kind === 'AUDIO')
    return { service: 'AUDIO', identifier: media.identifier };
  if (!media.identifier.endsWith(QTUBE_METADATA_SUFFIX)) return null;
  return {
    service: 'VIDEO',
    identifier: media.identifier.slice(0, -QTUBE_METADATA_SUFFIX.length),
  };
}

async function searchFileSize(
  service: string,
  name: string,
  identifier: string
): Promise<number | undefined> {
  try {
    const results = await qortalRequest({
      action: 'SEARCH_QDN_RESOURCES',
      service,
      name,
      exactMatchNames: true,
      identifier,
      mode: 'ALL',
      limit: 5,
    });
    // The search matches identifiers that contain the text, so check it.
    const match = Array.isArray(results)
      ? (results as SearchResult[]).find(
          (result) => result?.identifier === identifier && result?.name === name
        )
      : undefined;
    return typeof match?.size === 'number' && match.size > 0
      ? match.size
      : undefined;
  } catch (error) {
    console.error('Failed to look up media size:', error);
    return undefined;
  }
}

/**
 * Size in bytes of a card's public video or audio file, from a small QDN
 * search instead of downloading the media metadata DOCUMENT. Undefined when
 * there is no media or the size can't be found.
 */
export function useCardMediaSize(
  media: CardMedia | undefined,
  kind: 'VIDEO' | 'AUDIO',
  fallbackName: string
) {
  const [size, setSize] = useState<number | undefined>(undefined);
  const name = media?.name || fallbackName;
  const resource = media ? getFileResource(media, kind) : null;
  const service = resource?.service;
  const identifier = resource?.identifier;

  useEffect(() => {
    setSize(undefined);
    if (!service || !identifier || !name) return;
    let active = true;
    const cacheKey = `${service}-${name}-${identifier}`;
    let lookup = sizeCache.get(cacheKey);
    if (!lookup) {
      lookup = searchFileSize(service, name, identifier);
      sizeCache.set(cacheKey, lookup);
    }
    lookup.then((found) => {
      if (active) setSize(found);
    });
    return () => {
      active = false;
    };
  }, [service, name, identifier]);

  return size;
}
