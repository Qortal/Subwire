/**
 * Small cover thumbnails (96x96 WebP data URLs, a few KB each) for search
 * results. Article JSON is 8 KB to 480 KB and a cover alone can be 330 KB of
 * base64, so typing must never download whole articles. Thumbs are made when
 * an ArticleCard has already loaded its article, or prefetched for the top
 * few typeahead results once the query has settled.
 */
import { ensureImageDataUrl } from './imageDataUrl';
import { isAbortError, searchStore, throwIfAborted } from './searchIndex';

const THUMB_SIZE = 96;
const MEMORY_SIZE = 300;
const MAX_PREFETCH_SIZE = 600_000;
const MAX_CONCURRENT = 2;

export interface ThumbSource {
  name: string;
  identifier: string;
  created?: number;
  updated?: number;
  size?: number;
}

export function coverThumbKey(meta: ThumbSource): string {
  return `thumb:${meta.name}/${meta.identifier}/${meta.updated || meta.created || 0}`;
}

const memory = new Map<string, string>();
const pending = new Set<string>();
const missing = new Set<string>();
const listeners = new Set<() => void>();

function remember(key: string, dataUrl: string) {
  memory.delete(key);
  memory.set(key, dataUrl);
  while (memory.size > MEMORY_SIZE) {
    const oldest = memory.keys().next().value;
    if (oldest === undefined) break;
    memory.delete(oldest);
  }
  listeners.forEach((fn) => fn());
}

export function subscribeCoverThumbs(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Thumb from memory, or undefined. */
export function getCoverThumb(key: string): string | undefined {
  return memory.get(key);
}

/** Thumb from memory or IndexedDB, or undefined. */
export async function loadCoverThumb(key: string): Promise<string | undefined> {
  const hit = memory.get(key);
  if (hit) return hit;
  try {
    const saved = await searchStore.getItem<string>(key);
    if (typeof saved === 'string' && saved.startsWith('data:')) {
      remember(key, saved);
      return saved;
    }
  } catch {
    // Storage unavailable: no persisted thumb.
  }
  return undefined;
}

function base64ToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',');
  const header = dataUrl.slice(0, comma);
  const mime = header.match(/^data:([^;]+)/)?.[1] || 'image/webp';
  const bin = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function decodeImage(blob: Blob): Promise<
  CanvasImageSource & {
    width: number;
    height: number;
  }
> {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(blob);
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Cover-crops an image to 96x96 WebP. Returns null if the browser can't. */
async function makeThumb(src: string): Promise<string | null> {
  try {
    const dataUrl = ensureImageDataUrl(src);
    if (!dataUrl) return null;
    const image = await decodeImage(base64ToBlob(dataUrl));
    const scale = Math.max(THUMB_SIZE / image.width, THUMB_SIZE / image.height);
    const w = image.width * scale;
    const h = image.height * scale;
    const dx = (THUMB_SIZE - w) / 2;
    const dy = (THUMB_SIZE - h) / 2;
    if (typeof OffscreenCanvas !== 'undefined') {
      try {
        const canvas = new OffscreenCanvas(THUMB_SIZE, THUMB_SIZE);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(image, dx, dy, w, h);
          const blob = await canvas.convertToBlob({
            type: 'image/webp',
            quality: 0.7,
          });
          return await blobToDataUrl(blob);
        }
      } catch {
        // Fall through to a regular canvas.
      }
    }
    const canvas = document.createElement('canvas');
    canvas.width = THUMB_SIZE;
    canvas.height = THUMB_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(image, dx, dy, w, h);
    const out = canvas.toDataURL('image/webp', 0.7);
    return out.startsWith('data:image/') ? out : null;
  } catch {
    return null;
  }
}

async function storeThumb(key: string, src: string) {
  const thumb = await makeThumb(src);
  if (!thumb) return;
  remember(key, thumb);
  searchStore.setItem(key, thumb).catch(() => {
    // The memory copy still works.
  });
}

const whenIdle = (fn: () => void) => {
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(fn, { timeout: 2000 });
  } else {
    setTimeout(fn, 200);
  }
};

/**
 * Called by ArticleCard once its article (and so its cover) has loaded:
 * makes the thumb in idle time, unless one already exists.
 */
export function rememberCoverFromArticle(
  meta: ThumbSource,
  data: { coverImage?: { src?: string } } | null | undefined
) {
  const src = data?.coverImage?.src;
  if (!src || !meta?.name || !meta.identifier) return;
  const key = coverThumbKey(meta);
  if (memory.has(key) || pending.has(key)) return;
  pending.add(key);
  whenIdle(async () => {
    try {
      if (!(await loadCoverThumb(key))) await storeThumb(key, src);
    } finally {
      pending.delete(key);
    }
  });
}

function decodeBase64Json(b64: string): unknown {
  const bin = atob(b64.trim());
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return JSON.parse(new TextDecoder().decode(bytes));
}

async function prefetchOne(row: ThumbSource, signal: AbortSignal) {
  const key = coverThumbKey(row);
  if (memory.has(key) || pending.has(key) || missing.has(key)) return;
  pending.add(key);
  try {
    if (await loadCoverThumb(key)) return;
    throwIfAborted(signal);
    const res = await fetch(
      `/arbitrary/DOCUMENT/${encodeURIComponent(row.name)}/${encodeURIComponent(row.identifier)}?encoding=base64`,
      { signal }
    );
    if (!res.ok) return;
    const article = decodeBase64Json(await res.text()) as {
      coverImage?: { src?: string };
    };
    throwIfAborted(signal);
    const src = article?.coverImage?.src;
    if (src) await storeThumb(key, src);
    else missing.add(key);
  } catch (e) {
    if (!isAbortError(e)) missing.add(key);
  } finally {
    pending.delete(key);
  }
}

/**
 * Fetches the covers of a few rows still missing a thumb, at most two at a
 * time. Large articles are skipped. Stops when the signal is aborted.
 */
export async function prefetchCoverThumbs(
  rows: ThumbSource[],
  signal: AbortSignal
): Promise<void> {
  const queue = rows.filter((r) => {
    const key = coverThumbKey(r);
    return (
      !memory.has(key) &&
      !missing.has(key) &&
      (r.size || 0) <= MAX_PREFETCH_SIZE
    );
  });
  const worker = async () => {
    while (queue.length && !signal.aborted) {
      const row = queue.shift();
      if (row) await prefetchOne(row, signal);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(MAX_CONCURRENT, queue.length) }, worker)
  );
}
