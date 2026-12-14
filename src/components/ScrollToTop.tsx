import { useEffect, useState } from 'react';
import { Fab, Tooltip, Zoom } from '@mui/material';
import { KeyboardArrowUp as ArrowUpIcon } from '@mui/icons-material';

// Shown once the reader is this many window heights down the page
const SHOW_AFTER_SCREENS = 1.5;

/** A floating 'Back to top' button for long pages. */
export const ScrollToTop = () => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      setVisible(window.scrollY > window.innerHeight * SHOW_AFTER_SCREENS);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  const scrollToTop = () => {
    const reduceMotion = window.matchMedia?.(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  };

  return (
    <Zoom in={visible} unmountOnExit>
      <Tooltip title="Back to top" placement="left">
        <Fab
          size="medium"
          color="primary"
          aria-label="Back to top"
          onClick={scrollToTop}
          data-reader-no-print
          sx={{
            position: 'fixed',
            right: { xs: 16, sm: 24 },
            bottom: { xs: 16, sm: 24 },
            zIndex: 1050,
          }}
        >
          <ArrowUpIcon />
        </Fab>
      </Tooltip>
    </Zoom>
  );
};
