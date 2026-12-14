// Small text helpers for the article cards.

/**
 * Drops Markdown emphasis markers (`**bold**`, `__bold__`, `*it*`, `_it_`)
 * so a subtitle written with them reads as plain text on a card. Underscores
 * inside words, like snake_case, are kept.
 */
export function stripInlineMarkdown(text: string | undefined) {
  if (!text) return text;
  return text
    .replace(/(\*\*|__)(\S(?:.*?\S)?)\1/g, '$2')
    .replace(/(^|[^\w*])([*_])(\S(?:.*?\S)?)\2(?![\w*])/g, '$1$3');
}
