import { useEffect, useMemo } from 'react';
import type { ArticleImage } from '../utils/articleQdn';
import {
  createArticleImageUrls,
  revokeArticleImageUrls,
} from '../utils/articleImages';

interface Entry {
  urls: string[];
  users: number;
  revokeTimer?: ReturnType<typeof setTimeout>;
}

const NO_URLS: string[] = [];

// One set of URLs per images array, so a render React repeats (Strict Mode)
// or two components showing the same article share the same Blobs.
const entries = new WeakMap<ArticleImage[], Entry>();

// The article left last keeps its URLs for a while. Text with pictures copied
// in the reader can then still be pasted on the Write page, whose editor
// reads a pasted blob: image only while its URL works. Only one is kept.
const KEEP_LAST_MS = 10 * 60_000;
let keptLast: { images: ArticleImage[]; entry: Entry } | null = null;

function getEntry(images: ArticleImage[]): Entry {
  let entry = entries.get(images);
  if (!entry) {
    entry = { urls: createArticleImageUrls(images), users: 0 };
    entries.set(images, entry);
  }
  return entry;
}

function free(images: ArticleImage[], entry: Entry) {
  if (entry.users > 0) return;
  clearTimeout(entry.revokeTimer);
  if (keptLast?.entry === entry) keptLast = null;
  revokeArticleImageUrls(entry.urls);
  entries.delete(images);
}

/**
 * Object URLs for an article's inline images, in the order of `images`.
 * They stay valid while a component uses them. After the last one unmounts
 * or moves on to other images, they stay valid until another article is
 * left or for 10 minutes, then they are freed.
 */
export function useArticleImageUrls(images?: ArticleImage[] | null): string[] {
  const urls = useMemo(
    () => (images && images.length > 0 ? getEntry(images).urls : NO_URLS),
    [images]
  );

  useEffect(() => {
    if (!images || images.length === 0) return;
    const entry = getEntry(images);
    clearTimeout(entry.revokeTimer);
    entry.users++;
    return () => {
      entry.users--;
      // Wait a moment: Strict Mode unmounts and mounts again right away, and
      // the second mount must find the same URLs still working.
      clearTimeout(entry.revokeTimer);
      entry.revokeTimer = setTimeout(() => {
        if (entry.users > 0) return;
        const previous = keptLast;
        keptLast = { images, entry };
        if (previous && previous.entry !== entry) {
          free(previous.images, previous.entry);
        }
        entry.revokeTimer = setTimeout(() => free(images, entry), KEEP_LAST_MS);
      }, 0);
    };
  }, [images]);

  return urls;
}
