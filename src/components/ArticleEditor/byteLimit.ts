// QDN keeps the first 75 bytes of the title and 180 of the subtitle in the
// resource metadata that search reads (publishArticle cuts them there).
export const TITLE_MAX_BYTES = 75;
export const SUBTITLE_MAX_BYTES = 180;

const encoder = new TextEncoder();

export function byteLength(text: string): number {
  return encoder.encode(text.trim()).length;
}

/** The byte counter near the limit, and a gentle warning over it. */
export function byteLimitHint(
  text: string,
  limit: number,
  field: 'title' | 'subtitle'
): { text: string; over: boolean } | null {
  const bytes = byteLength(text);
  if (bytes <= limit * 0.8) return null;
  const over = bytes > limit;
  return {
    text: over
      ? `${bytes}/${limit} bytes · Search only shows the first ${limit} bytes of the ${field}. The full ${field} still shows in the article.`
      : `${bytes}/${limit} bytes`,
    over,
  };
}

/** Props for a title or subtitle TextField, with its hint and label. */
export function byteLimitProps(
  text: string,
  limit: number,
  field: 'title' | 'subtitle'
) {
  const hint = byteLimitHint(text, limit, field);
  return {
    helperText: hint?.text,
    slotProps: {
      htmlInput: { 'aria-label': field === 'title' ? 'Title' : 'Subtitle' },
      formHelperText: {
        sx: {
          color: hint?.over ? 'warning.main' : 'text.secondary',
          mx: 1.75,
        },
      },
    },
  };
}
