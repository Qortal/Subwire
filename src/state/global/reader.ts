import { atomWithStorage } from 'jotai/utils';

/** Article text sizes, as a multiple of the article's normal size. */
export const READER_FONT_SCALES = [0.9, 1, 1.15, 1.3];
export const DEFAULT_READER_FONT_SCALE = 1;

// Kept on this device only, like the app's other reader settings. Shared by
// the article page and Settings, so both always show the same value.
export const readerFontScaleAtom = atomWithStorage<number>(
  'subwire_reader_font_scale',
  DEFAULT_READER_FONT_SCALE,
  undefined,
  { getOnInit: true }
);

// Whether the reader has minimized the contents side rail. Kept on this
// device only, like the text size, and read once.
export const tocCollapsedAtom = atomWithStorage<boolean>(
  'subwire_toc_collapsed',
  false,
  undefined,
  { getOnInit: true }
);

/** Whether the reading progress bar shows, per account address. */
export const readingProgressByAddressAtom = atomWithStorage<
  Record<string, boolean>
>('subwire_reading_progress_by_address', {}, undefined, { getOnInit: true });
