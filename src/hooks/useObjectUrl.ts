import { useEffect, useState } from 'react';

/**
 * Returns an object URL for a file, or undefined when there is no file.
 * The URL is revoked when the file changes or the component unmounts.
 */
export function useObjectUrl(file: Blob | null | undefined) {
  const [url, setUrl] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!file) {
      setUrl(undefined);
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  return url;
}
