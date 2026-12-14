import { useEffect, useRef, useState } from 'react';
import { Avatar, type AvatarProps } from '@mui/material';

/**
 * MUI Avatar that only starts loading its image once it is close to the
 * viewport. MUI preloads `src` with `new Image()`, so `loading="lazy"` on the
 * rendered <img> alone does not stop off-screen avatars from downloading.
 * Until then the fallback (children, usually the first letter) is shown.
 */
export const LazyAvatar = ({
  src,
  ...props
}: Omit<AvatarProps, 'slotProps'>) => {
  const ref = useRef<HTMLDivElement>(null);
  const [isNear, setIsNear] = useState(
    () => typeof IntersectionObserver === 'undefined'
  );

  useEffect(() => {
    if (isNear || !ref.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [isNear]);

  return (
    <Avatar
      ref={ref}
      src={isNear ? src : undefined}
      slotProps={{ img: { loading: 'lazy', decoding: 'async' } }}
      {...props}
    />
  );
};
