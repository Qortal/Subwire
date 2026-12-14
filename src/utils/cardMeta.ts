// Small text helpers for the article cards.

const WORDS_PER_MINUTE = 200;
// An edit made within this time of publishing isn't worth pointing out.
const EDITED_THRESHOLD_MS = 60 * 60 * 1000;

/**
 * Drops Markdown emphasis markers (`**bold**`, `__bold__`, `*it*`, `_it_`)
 * so a subtitle written with them reads as plain text on a card. Underscores
 * inside words, like snake_case, are kept. A lone `**` or `__` that opens a
 * word but is never closed, as in a subtitle cut short, is dropped too.
 */
export function stripInlineMarkdown(text: string | undefined) {
  if (!text) return text;
  return text
    .replace(/(\*\*|__)(\S(?:.*?\S)?)\1/g, '$2')
    .replace(/(^|[^\w*])([*_])(\S(?:.*?\S)?)\2(?![\w*])/g, '$1$3')
    .replace(/(^|\s)(\*\*|__)(?=\S)(?![\s\S]*\2)/g, '$1');
}

/** Minutes needed to read a Markdown body, at least 1. */
export function getReadingMinutes(markdown: string | undefined) {
  if (!markdown) return undefined;
  const text = markdown
    // Inline images and link targets aren't read.
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\]\([^)]*\)/g, ' ');
  const words = text.split(/\s+/).filter((word) => /\w/.test(word)).length;
  if (words === 0) return undefined;
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

/** `12:34`, or `1:02:03` from an hour up. */
export function formatMediaDuration(seconds: number | undefined) {
  if (typeof seconds !== 'number' || !isFinite(seconds) || seconds <= 0) {
    return undefined;
  }
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = String(total % 60).padStart(2, '0');
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${secs}`
    : `${minutes}:${secs}`;
}

/** True when a resource was updated well after it was first published. */
export function wasEdited(created: number | undefined, updated?: number) {
  return (
    typeof created === 'number' &&
    typeof updated === 'number' &&
    updated > created + EDITED_THRESHOLD_MS
  );
}
