/**
 * Reading time and word count for article Markdown.
 *
 * Latin-script text is counted in words at about 230 words per minute.
 * Chinese and Japanese text has no spaces between words, so each Han,
 * Hiragana or Katakana character is counted on its own, at about 500
 * characters per minute.
 */

const WORDS_PER_MINUTE = 230;
const CJK_CHARS_PER_MINUTE = 500;

const CJK_CHAR = /[぀-ヿ㐀-䶿一-鿿豈-﫿ｦ-ﾟ]/g;

export interface ReadingStats {
  /** Words, with each CJK character counted as one word. */
  words: number;
  /** Whole minutes, at least 1 when there is any text, else 0. */
  minutes: number;
}

/** Strips Markdown and HTML syntax, leaving the readable text. */
export function markdownToPlainText(markdown: string): string {
  return (
    markdown
      // Fenced code blocks: keep the code, drop the fences
      .replace(/```[^\n]*\n?/g, ' ')
      // Images, including subwire-image:// references
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      // Links: keep the link text
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      // HTML tags
      .replace(/<[^>]+>/g, ' ')
      // Bare URLs
      .replace(/\b(?:https?|qortal):\/\/\S+/gi, ' ')
      // Markdown punctuation: headings, emphasis, quotes, lists, tables
      .replace(/[#*_~`>|]/g, ' ')
      .replace(/^\s*(?:[-+]|\d+\.)\s+/gm, ' ')
  );
}

export function readingStats(
  markdown: string | undefined | null
): ReadingStats {
  if (!markdown) return { words: 0, minutes: 0 };

  const text = markdownToPlainText(markdown);
  const cjkChars = text.match(CJK_CHAR)?.length ?? 0;
  const latinWords = text
    .replace(CJK_CHAR, ' ')
    .split(/\s+/)
    .filter((token) => /[\p{L}\p{N}]/u.test(token)).length;

  const words = latinWords + cjkChars;
  if (words === 0) return { words: 0, minutes: 0 };

  const minutes = Math.max(
    1,
    Math.ceil(latinWords / WORDS_PER_MINUTE + cjkChars / CJK_CHARS_PER_MINUTE)
  );
  return { words, minutes };
}

/** Formats seconds as m:ss or h:mm:ss. */
export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const ss = s.toString().padStart(2, '0');
  return h > 0 ? `${h}:${m.toString().padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Reading time in whole minutes (0 when there is no text). */
export function readingTime(markdown: string | undefined | null): number {
  return readingStats(markdown).minutes;
}
