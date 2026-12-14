import { RefObject, useEffect, useState } from 'react';

/**
 * Becomes true once the element is on screen or close to it, and stays true.
 * Use it to start loading something only when it is about to be seen.
 */
export function useNearViewport(
  ref: RefObject<Element | null>,
  enabled = true,
  rootMargin = '200px'
) {
  const [isNear, setIsNear] = useState(false);

  useEffect(() => {
    if (!enabled || isNear) return;
    const element = ref.current;
    if (!element) return;
    if (typeof IntersectionObserver === 'undefined') {
      setIsNear(true);
      return;
    }
    const observer = new IntersectionObserver(
      (records) => {
        if (records.some((record) => record.isIntersecting)) {
          setIsNear(true);
          observer.disconnect();
        }
      },
      { rootMargin }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, enabled, isNear, rootMargin]);

  return isNear;
}
