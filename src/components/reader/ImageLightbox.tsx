import { RefObject, useEffect, useState } from 'react';
import {
  Box,
  Dialog,
  GlobalStyles,
  IconButton,
  Typography,
} from '@mui/material';
import { Close as CloseIcon } from '@mui/icons-material';

interface ImageLightboxProps {
  /** The element that holds the rendered article HTML. */
  contentRef: RefObject<HTMLElement | null>;
  /** The rendered article HTML, so the click handler follows the body. */
  html: string;
}

// Smaller images (icons, emoji) aren't worth enlarging
const MIN_ZOOM_WIDTH = 64;

/**
 * Opens an image from the article body full screen when it is clicked.
 * Images inside links keep their link.
 */
export const ImageLightbox = ({ contentRef, html }: ImageLightboxProps) => {
  const [image, setImage] = useState<{ src: string; alt: string } | null>(null);

  useEffect(() => {
    const root = contentRef.current;
    if (!root || !html) return;

    // One listener on the body element, so it survives React resetting the
    // HTML inside it
    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLImageElement)) return;
      if (target.closest('a')) return;
      if (target.naturalWidth && target.naturalWidth < MIN_ZOOM_WIDTH) return;
      if (!target.currentSrc && !target.src) return;
      setImage({ src: target.currentSrc || target.src, alt: target.alt });
    };

    root.setAttribute('data-reader-zoom', '');
    root.addEventListener('click', onClick);
    return () => {
      root.removeEventListener('click', onClick);
      root.removeAttribute('data-reader-zoom');
    };
  }, [contentRef, html]);

  const close = () => setImage(null);

  return (
    <>
      <GlobalStyles
        styles={{
          '[data-reader-zoom] img': { cursor: 'zoom-in' },
          '[data-reader-zoom] a img': { cursor: 'pointer' },
        }}
      />
      <Dialog
        open={!!image}
        onClose={close}
        maxWidth={false}
        aria-label={image?.alt || 'Image'}
        slotProps={{
          paper: {
            sx: {
              bgcolor: 'transparent',
              boxShadow: 'none',
              m: 1,
              maxWidth: 'calc(100vw - 16px)',
              maxHeight: 'calc(100vh - 16px)',
              overflow: 'visible',
            },
          },
          backdrop: { sx: { bgcolor: 'rgba(0, 0, 0, 0.88)' } },
        }}
      >
        {image && (
          <Box
            onClick={close}
            sx={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 1,
              cursor: 'zoom-out',
            }}
          >
            <Box
              component="img"
              src={image.src}
              alt={image.alt}
              sx={{
                display: 'block',
                maxWidth: 'calc(100vw - 32px)',
                maxHeight: image.alt
                  ? 'calc(100vh - 80px)'
                  : 'calc(100vh - 32px)',
                objectFit: 'contain',
                borderRadius: 1,
              }}
            />
            {image.alt && (
              <Typography
                variant="body2"
                sx={{ color: 'rgba(255, 255, 255, 0.85)', textAlign: 'center' }}
              >
                {image.alt}
              </Typography>
            )}
          </Box>
        )}
        <IconButton
          aria-label="Close image"
          onClick={close}
          sx={{
            position: 'fixed',
            top: 12,
            right: 12,
            color: 'white',
            bgcolor: 'rgba(0, 0, 0, 0.5)',
            '&:hover': { bgcolor: 'rgba(0, 0, 0, 0.7)' },
          }}
        >
          <CloseIcon />
        </IconButton>
      </Dialog>
    </>
  );
};
