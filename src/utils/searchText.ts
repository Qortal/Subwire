/**
 * Text helpers for search: accent folding, tokenizing, word-start matching,
 * highlight ranges and SubWire link parsing. Pure functions, no React.
 */

import { isOwnAppName } from './appLinks';

export const MAX_QUERY_LENGTH = 100;
const MAX_TOKENS = 6;

/** Lower-case and strip accents, so "Zürich" and "zurich" compare equal. */
export function fold(s: string): string {
  return (s || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Trim and clamp a raw query to the length search works with. */
export function cleanQuery(q: string): string {
  return (q || '').slice(0, MAX_QUERY_LENGTH).trim();
}

/** Folded words of a query (at most 6). */
export function tokenize(q: string): string[] {
  return fold(cleanQuery(q)).split(/\s+/).filter(Boolean).slice(0, MAX_TOKENS);
}

/**
 * A leading "@" limits the search to writers.
 * Returns the query without it.
 */
export function parseQuery(q: string): { text: string; writersOnly: boolean } {
  const text = cleanQuery(q);
  if (text.startsWith('@')) {
    return { text: text.slice(1).trim(), writersOnly: true };
  }
  return { text, writersOnly: false };
}

const SEPARATOR = /[^\p{L}\p{N}]/u;

/**
 * Index of `tok` in `hay` where it starts a word (position 0 or right after a
 * character that is not a letter or digit), else -1.
 */
export function wordStartIndex(hay: string, tok: string): number {
  if (!tok) return -1;
  let i = hay.indexOf(tok);
  while (i !== -1) {
    if (i === 0 || SEPARATOR.test(hay[i - 1])) return i;
    i = hay.indexOf(tok, i + 1);
  }
  return -1;
}

/**
 * Character ranges of `original` to highlight for the given folded tokens.
 * Returns [] when folding changes the length (some ligatures), because the
 * folded positions would no longer line up with the original text.
 */
export function matchRanges(
  original: string,
  tokens: string[]
): Array<[number, number]> {
  if (!original || tokens.length === 0) return [];
  const folded = fold(original);
  if (folded.length !== original.length) return [];
  const ranges: Array<[number, number]> = [];
  for (const tok of tokens) {
    let i = wordStartIndex(folded, tok);
    if (i === -1 && tok.length > 1) i = folded.indexOf(tok);
    if (i !== -1) ranges.push([i, i + tok.length]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([r[0], r[1]]);
  }
  return merged;
}

const QORTAL_LINK =
  /^qortal:\/\/app\/([^/]+)\/(?:article|publication)\/([^/]+)\/([A-Za-z0-9._~-]+)\/?(?:[?#].*)?$/i;
const PATH_LINK =
  /^\/(?:article|publication)\/([^/]+)\/([A-Za-z0-9._~-]+)\/?(?:[?#].*)?$/;

/**
 * Recognises a pasted SubWire link:
 * qortal://APP/Subwire/article/<name>/<id>,
 * qortal://app/subwire/publication/<name>/<id>, or /publication/<name>/<id>.
 * In a copy published under another name to test it, links to that copy
 * count too.
 */
export function parseSubwireLink(
  q: string
): { name: string; identifier: string } | null {
  const s = (q || '').trim();
  const app = s.match(QORTAL_LINK);
  const m = app
    ? isOwnAppName(app[1])
      ? app.slice(2)
      : null
    : s.match(PATH_LINK)?.slice(1);
  if (!m) return null;
  let name = m[0];
  try {
    name = decodeURIComponent(name);
  } catch {
    // Keep the raw name if it isn't valid percent-encoding.
  }
  name = name.trim();
  if (!name) return null;
  return { name, identifier: m[1] };
}
