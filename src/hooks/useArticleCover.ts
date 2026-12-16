import { RefObject, useEffect, useState } from 'react';
import { ensureImageDataUrl } from '../utils/imageDataUrl';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

// Start loading a little before the card scrolls into view
const ROOT_MARGIN = '300px 0px';

// Covers already looked up this session: a small data URL, or null for none.
// Only a downscaled cover is kept, not the article, and only the latest few.
const MAX_COVERS = 60;
const covers = new Map<string, string | null>();
// Lookups still in flight, so each article is fetched once
const requests = new Map<string, Promise<string | null>>();

// Wide enough for a blurred card background
const THUMB_WIDTH = 400;

const remember = (key: string, url: string | null) => {
  covers.delete(key);
  covers.set(key, url);
  // A Map keeps insertion order, so the first key is the oldest
  while (covers.size > MAX_COVERS) {
    covers.delete(covers.keys().next().value as string);
  }
};

/**
 * Redraws a cover at most THUMB_WIDTH wide, so the session keeps a few KB per
 * card instead of the full image. Falls back to the original if that fails.
 */
const downscale = async (src: string): Promise<string> => {
  try {
    const image = new Image();
    image.src = src;
    await image.decode();
    if (image.naturalWidth <= THUMB_WIDTH) return src;
    const canvas = document.createElement('canvas');
    canvas.width = THUMB_WIDTH;
    canvas.height = Math.max(
      1,
      Math.round((image.naturalHeight * THUMB_WIDTH) / image.naturalWidth)
    );
    const context = canvas.getContext('2d');
    if (!context) return src;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const thumb = canvas.toDataURL('image/webp', 0.7);
    return thumb.length < src.length ? thumb : src;
  } catch {
    return src;
  }
};

const coverKey = (name: string, identifier: string) => `${name}/${identifier}`;

/** Reads an article DOCUMENT as Hub or Core returns it: an object, JSON text or base64 JSON. */
const parseArticle = (response: unknown): Record<string, unknown> | null => {
  if (response && typeof response === 'object') {
    return response as Record<string, unknown>;
  }
  if (typeof response !== 'string') return null;
  try {
    return JSON.parse(response);
  } catch {
    const bytes = Uint8Array.from(atob(response), (char) => char.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  }
};

const loadCover = (
  name: string,
  identifier: string
): Promise<string | null> => {
  const key = coverKey(name, identifier);
  let request = requests.get(key);
  if (!request) {
    request = qortalRequest({
      action: 'FETCH_QDN_RESOURCE',
      service: 'DOCUMENT',
      name,
      identifier,
    })
      .then((response) => {
        const cover = parseArticle(response)?.coverImage as
          | { src?: unknown }
          | undefined;
        const src =
          typeof cover?.src === 'string' ? ensureImageDataUrl(cover.src) : null;
        return src ? downscale(src) : null;
      })
      // A failed fetch counts as no cover, and isn't tried again
      .catch(() => null)
      .then((url) => {
        remember(key, url);
        requests.delete(key);
        return url;
      });
    requests.set(key, request);
  }
  return request;
};

/**
 * An article's cover image, fetched once the element is near the viewport.
 * Each article is fetched once, and its cover kept among the latest few.
 *
 * @param name - The article's author
 * @param identifier - The article's identifier
 * @param elementRef - The element whose visibility starts the fetch
 * @returns The cover as a data URL, or undefined while unknown or if there is none
 */
export function useArticleCover(
  name: string,
  identifier: string,
  elementRef: RefObject<HTMLElement | null>
): string | undefined {
  const key = coverKey(name, identifier);
  const [loaded, setLoaded] = useState<{ key: string; url: string | null }>();
  const known = covers.has(key);

  useEffect(() => {
    if (known) return;
    const element = elementRef.current;
    if (!element) return;
    let cancelled = false;
    const start = () => {
      loadCover(name, identifier).then((url) => {
        if (!cancelled) setLoaded({ key, url });
      });
    };
    if (typeof IntersectionObserver === 'undefined') {
      start();
      return () => {
        cancelled = true;
      };
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          start();
        }
      },
      { rootMargin: ROOT_MARGIN }
    );
    observer.observe(element);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [key, known, name, identifier, elementRef]);

  if (known) return covers.get(key) ?? undefined;
  return loaded?.key === key ? (loaded.url ?? undefined) : undefined;
}
