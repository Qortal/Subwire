import { useEffect } from 'react';
import { useAtom } from 'jotai';
import { atomWithStorage } from 'jotai/utils';
import { Box, IconButton, Tooltip, Typography } from '@mui/material';
import {
  TextDecrease as SmallerIcon,
  TextIncrease as LargerIcon,
} from '@mui/icons-material';

/** Text sizes, as a multiple of the article's normal size. */
const SCALES = [0.9, 1, 1.15, 1.3];
const DEFAULT_SCALE = 1;

/** The CSS variable the article body reads its text size from. */
const SCALE_VARIABLE = '--reader-font-scale';

// Kept on this device only, like the app's other reader settings
const fontScaleAtom = atomWithStorage<number>(
  'subwire_reader_font_scale',
  DEFAULT_SCALE,
  undefined,
  { getOnInit: true }
);

/** A− and A+ buttons that set the article text size and remember it. */
export const TextSizeControl = () => {
  const [storedScale, setScale] = useAtom(fontScaleAtom);
  const scale = SCALES.includes(storedScale) ? storedScale : DEFAULT_SCALE;
  const index = SCALES.indexOf(scale);

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty(SCALE_VARIABLE, String(scale));
    return () => {
      root.style.removeProperty(SCALE_VARIABLE);
    };
  }, [scale]);

  return (
    <Box
      role="group"
      aria-label="Text size"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.25,
        border: 1,
        borderColor: 'divider',
        borderRadius: 5,
        px: 0.5,
      }}
    >
      <Tooltip title="Smaller text">
        <span>
          <IconButton
            size="small"
            aria-label="Smaller text"
            disabled={index <= 0}
            onClick={() => setScale(SCALES[index - 1])}
          >
            <SmallerIcon fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>
      <Typography
        variant="caption"
        color="text.secondary"
        aria-live="polite"
        sx={{ minWidth: 36, textAlign: 'center' }}
      >
        {Math.round(scale * 100)}%
      </Typography>
      <Tooltip title="Larger text">
        <span>
          <IconButton
            size="small"
            aria-label="Larger text"
            disabled={index >= SCALES.length - 1}
            onClick={() => setScale(SCALES[index + 1])}
          >
            <LargerIcon fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>
    </Box>
  );
};
