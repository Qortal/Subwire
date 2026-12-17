/** Longer than two lines of a card, which clamps it anyway */
const MAX_LENGTH = 220;

/**
 * The first line of an article's text, as plain words, for a card that has
 * no subtitle to show: images, headings' and lists' marks, emphasis, code
 * marks and HTML tags are left out, and a link keeps only its text.
 * Empty when the article has no words (or only pictures).
 */
export function articleExcerpt(content: unknown): string {
  if (typeof content !== 'string' || !content) return '';
  for (const raw of content.split(/\r?\n/)) {
    const line = raw
      // Pictures, in Markdown and in HTML
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/<img\b[^>]*>/gi, ' ')
      // Links keep their text
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/<[^>]+>/g, ' ')
      // Block marks: headings, quotes, list items, rules
      .replace(/^\s{0,3}(#{1,6}\s+|>\s*|[-*+]\s+|\d+[.)]\s+)/, '')
      .replace(/^\s*([-*_]\s*){3,}$/, '')
      // Emphasis and code marks
      .replace(/(\*\*|__|~~|`+)/g, '')
      .replace(/(^|\s)[*_](\S)/g, '$1$2')
      .replace(/(\S)[*_](?=\s|$|[.,;:!?])/g, '$1')
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (/[\p{L}\p{N}]/u.test(line)) {
      return line.length > MAX_LENGTH
        ? `${line.slice(0, MAX_LENGTH).trimEnd()}…`
        : line;
    }
  }
  return '';
}
