/**
 * A comment's plain text in pieces: words, the people it mentions and its
 * links. Comments are never rendered as HTML.
 */

// A mention as written: `@{Name with spaces}`, or `@name` after a space.
const MENTION = /@\{([^}\n]+)\}|(^|\s)@([a-zA-Z0-9_-]+)(?=$|[\s.,!?;:)])/g;
const LINK = /(qortal:\/\/[^\s<>"]+|https?:\/\/[^\s<>"]+)/g;
const TRAILING = /[.,!?;:)\]}'"]+$/;
const HASHTAG = /#([\p{L}\p{N}_]{1,24})/gu;
const MAX_MENTIONS = 3;
const MAX_TAGS = 3;

export type CommentPiece =
  | { text: string }
  | { mention: string }
  | { link: string };

function linkPieces(text: string): CommentPiece[] {
  const pieces: CommentPiece[] = [];
  let at = 0;
  for (const match of text.matchAll(LINK)) {
    const start = match.index ?? 0;
    const trail = TRAILING.exec(match[0])?.[0] ?? '';
    const link = match[0].slice(0, match[0].length - trail.length);
    if (!link || /^(qortal|https?):\/\/$/.test(link)) continue;
    if (start > at) pieces.push({ text: text.slice(at, start) });
    pieces.push({ link });
    at = start + link.length;
  }
  if (at < text.length) pieces.push({ text: text.slice(at) });
  return pieces;
}

/** A comment's text in pieces: words, mentions and links. */
export function commentPieces(text: string): CommentPiece[] {
  const pieces: CommentPiece[] = [];
  let at = 0;
  for (const match of text.matchAll(MENTION)) {
    const lead = match[2] || '';
    const start = (match.index ?? 0) + lead.length;
    const name = (match[1] || match[3] || '').trim();
    if (!name) continue;
    if (start > at) pieces.push(...linkPieces(text.slice(at, start)));
    pieces.push({ mention: name });
    at = (match.index ?? 0) + match[0].length;
  }
  if (at < text.length) pieces.push(...linkPieces(text.slice(at)));
  return pieces;
}

/** The names a text mentions: each once, whatever its case, at most three. */
export function mentionsOf(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const piece of commentPieces(text)) {
    if (!('mention' in piece)) continue;
    const key = piece.mention.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(piece.mention);
    if (out.length >= MAX_MENTIONS) break;
  }
  return out;
}

/** A text's hashtags: lower case, each once, at most three. */
export function hashtagsOf(text: string): string[] {
  const out: string[] = [];
  for (const match of text.matchAll(HASHTAG)) {
    const tag = match[1].toLowerCase();
    if (!out.includes(tag)) out.push(tag);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

/**
 * How a mention is written: `@{Name}` when the name has a space (or any
 * character a bare `@name` can't hold), else `@Name`.
 */
export const mentionText = (name: string) =>
  /^[a-zA-Z0-9_-]+$/.test(name) ? `@${name}` : `@{${name}}`;
