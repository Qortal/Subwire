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

function getEntry(images: ArticleImage[]): Entry {
  let entry = entries.get(images);
  if (!entry) {
    entry = { urls: createArticleImageUrls(images), users: 0 };
    entries.set(images, entry);
  }
  return entry;
}

/**
 * Object URLs for an article's inline images, in the order of `images`.
 * They stay valid while a component uses them and are freed after the last
 * one unmounts or moves on to other images.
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
        revokeArticleImageUrls(entry.urls);
        entries.delete(images);
      }, 0);
    };
  }, [images]);

  return urls;
}
