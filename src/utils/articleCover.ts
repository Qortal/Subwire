import { base64ToObject } from 'qapp-core';
import { SERVICE_DOCUMENT } from '../constants/qdn';
import { articleExcerpt } from './articleExcerpt';

/**
 * Cover images of publications, for small previews such as the home page's
 * "Continue reading" cards. Each publication is fetched at most once per
 * session and only its cover is kept, in memory: never in localStorage.
 * `null` means it has no public cover (or could not be loaded).
 */

const covers = new Map<string, string | null>();
const pending = new Map<string, Promise<string | null>>();
// Each loaded publication's subtitle, or else its first line: '' for none
const previews = new Map<string, string>();

const coverKey = (name: string, identifier: string) => `${name}/${identifier}`;

/** Turns a stored cover `src` (raw base64 WebP or a data URL) into a URL */
export function coverSrcToUrl(src: unknown): string | null {
  if (typeof src !== 'string' || !src) return null;
  return src.startsWith('data:') ? src : `data:image/webp;base64,${src}`;
}

/** The cover if it was already loaded, `undefined` if it never was */
export function getCachedArticleCover(
  name: string,
  identifier: string
): string | null | undefined {
  return covers.get(coverKey(name, identifier));
}

/** The subtitle, or else the first line, of a publication loadArticleCover loaded */
export function getArticlePreview(name: string, identifier: string): string {
  return previews.get(coverKey(name, identifier)) ?? '';
}

export function loadArticleCover(
  name: string,
  identifier: string
): Promise<string | null> {
  const key = coverKey(name, identifier);
  const cached = covers.get(key);
  if (cached !== undefined) return Promise.resolve(cached);
  const inFlight = pending.get(key);
  if (inFlight) return inFlight;

  const request = (async () => {
    try {
      const response = await fetch(
        `/arbitrary/${SERVICE_DOCUMENT}/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}?encoding=base64`
      );
      if (!response.ok) return null;
      const data = base64ToObject(await response.text()) as {
        coverImage?: { src?: unknown };
        subtitle?: unknown;
        content?: unknown;
      } | null;
      const subtitle =
        typeof data?.subtitle === 'string' ? data.subtitle.trim() : '';
      previews.set(key, subtitle || articleExcerpt(data?.content));
      // Fully encrypted publications have no public cover
      return coverSrcToUrl(data?.coverImage?.src);
    } catch {
      return null;
    }
  })().then((url) => {
    covers.set(key, url);
    pending.delete(key);
    return url;
  });

  pending.set(key, request);
  return request;
}
