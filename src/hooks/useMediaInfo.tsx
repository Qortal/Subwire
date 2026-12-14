// hooks/useMediaInfo.ts
import { useRef, useEffect } from 'react';
import type { MediaInfo, ReadChunkFunc } from 'mediainfo.js';

function makeReadChunk(file: File): ReadChunkFunc {
  return async (chunkSize: number, offset: number) =>
    new Uint8Array(await file.slice(offset, offset + chunkSize).arrayBuffer());
}

export function useMediaInfo() {
  const mediaInfoRef = useRef<MediaInfo<'text'> | null>(null);
  const loadingRef = useRef<Promise<MediaInfo<'text'> | null> | null>(null);
  const mountedRef = useRef(true);
  const isReady = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      mediaInfoRef.current?.close();
      mediaInfoRef.current = null;
      loadingRef.current = null;
      isReady.current = false;
    };
  }, []);

  /**
   * Loads MediaInfo (its code and the 2.5 MB WASM file) the first time a
   * file is checked, not when the page opens.
   */
  function loadMediaInfo(): Promise<MediaInfo<'text'> | null> {
    if (mediaInfoRef.current) return Promise.resolve(mediaInfoRef.current);
    if (loadingRef.current) return loadingRef.current;

    const loading = import('mediainfo.js')
      .then(({ default: mediaInfoFactory }) =>
        mediaInfoFactory({
          format: 'text',
          locateFile: () => `${import.meta.env.BASE_URL}MediaInfoModule.wasm`,
        })
      )
      .then((mi) => {
        // Unmounted while loading: free it instead of keeping it
        if (!mountedRef.current) {
          mi.close();
          return null;
        }
        mediaInfoRef.current = mi;
        isReady.current = true;
        return mi;
      })
      .catch((err) => {
        console.error('Failed to load MediaInfo WASM:', err);
        isReady.current = false;
        // Allow another try with the next file
        if (loadingRef.current === loading) loadingRef.current = null;
        return null;
      });
    loadingRef.current = loading;
    return loading;
  }

  /**
   * Analyzes the file and returns the full MediaInfo text output.
   */
  async function getMediaInfo(file: File): Promise<string | null> {
    const mediaInfo = await loadMediaInfo();
    if (!mediaInfo) {
      console.warn('MediaInfo not ready');
      return null;
    }

    try {
      return await mediaInfo.analyzeData(file.size, makeReadChunk(file));
    } catch (err) {
      console.error('Failed to analyze media info:', err);
      return null;
    }
  }

  /**
   * Detects if the file uses HEVC (H.265) codec.
   */
  async function isHEVC(file: File): Promise<boolean> {
    const result = await getMediaInfo(file);
    if (!result) return false;

    // Normalize result and match HEVC in a more robust way
    const normalized = result.toLowerCase();
    return normalized.includes('format') && normalized.includes('hevc');
  }

  return {
    getMediaInfo,
    isHEVC,
    isReady: isReady.current,
  };
}

