import { RefObject, useEffect, useState } from 'react';
import { ensureImageDataUrl } from '../utils/imageDataUrl';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

// Start loading a little before the card scrolls into view
const ROOT_MARGIN = '300px 0px';

// Covers already looked up this session: the data URL, or null for none.
// Only the cover is kept, not the article.
const covers = new Map<string, string | null>();
const requests = new Map<string, Promise<string | null>>();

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
        return typeof cover?.src === 'string'
          ? (ensureImageDataUrl(cover.src) ?? null)
          : null;
      })
      // A failed fetch counts as no cover, and isn't tried again
      .catch(() => null)
      .then((url) => {
        covers.set(key, url);
        return url;
      });
    requests.set(key, request);
  }
  return request;
};

/**
 * An article's cover image, fetched once the element is near the viewport.
 * Each article is fetched at most once per session.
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
