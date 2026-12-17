import { useEffect } from 'react';
import { useAtom } from 'jotai';
import { Box, IconButton, Tooltip, Typography } from '@mui/material';
import {
  TextDecrease as SmallerIcon,
  TextIncrease as LargerIcon,
} from '@mui/icons-material';
import {
  DEFAULT_READER_FONT_SCALE as DEFAULT_SCALE,
  READER_FONT_SCALES as SCALES,
  readerFontScaleAtom as fontScaleAtom,
} from '../../state/global/reader';

/** The CSS variable the article body reads its text size from. */
const SCALE_VARIABLE = '--reader-font-scale';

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
