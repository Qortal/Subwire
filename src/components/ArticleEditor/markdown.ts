// Markdown in and out of the article editor.
//
// Articles are stored as Markdown that SubWire's reader renders with marked
// (gfm + breaks) and Torq renders with its own small renderer, which does not
// read backslash escapes or entities. So each block is written with the
// lightest escaping that still parses back to the same block.
import type { Editor, JSONContent } from '@tiptap/core';
import type { MarkdownManager } from '@tiptap/markdown';

type Mark = NonNullable<JSONContent['marks']>[number];

interface NormNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  content?: NormNode[];
}

interface MdLexer {
  lex: (src: string) => unknown[];
}

interface ManagerInternals {
  subwireEscaper?: boolean;
  codeTypes: Set<string>;
  createLexer: () => MdLexer;
  encodeTextForMarkdown: (
    text: string,
    node: JSONContent,
    parent?: JSONContent
  ) => string;
}

// ---- escaping -----------------------------------------------------------
const PUNCT = /[!-/:-@[-`{-~]/;

// Only what can never be literal: an entity-looking "&", a tag-looking "<",
// and a backslash before punctuation.
function escLevel0(t: string): string {
  return t
    .replace(/\\(?=[!-/:-@[-`{-~])/g, '\\\\')
    .replace(/&(?=#\d+;|#x[0-9a-f]+;|[a-z][a-z0-9]*;)/gi, '&amp;')
    .replace(/<(?=[a-zA-Z/!?])/g, '\\<');
}

// Level 0 plus delimiter runs that could open or close something.
function escLevel1(t: string): string {
  const out = escLevel0(t).replace(
    /([*_~`])/g,
    (m: string, c: string, i: number, s: string) => {
      const prev = s[i - 1] ?? ' ';
      const next = s[i + 1] ?? ' ';
      if (
        c === '_' &&
        /[\p{L}\p{N}]/u.test(prev) &&
        /[\p{L}\p{N}]/u.test(next)
      ) {
        return m; // intraword
      }
      if (/\s/.test(prev) && /\s/.test(next)) return m; // lone, cannot flank
      return '\\' + m;
    }
  );
  return out.replace(/([[\]])/g, '\\$1');
}

// Every inline special character, as TipTap does by default.
function escLevel2(t: string): string {
  return escLevel0(t).replace(
    /([\\`*_[\]~])/g,
    (m: string, c: string, i: number, s: string) =>
      c === '\\' && PUNCT.test(s[i + 1] || '') ? m : '\\' + c
  );
}

const ESC = [escLevel0, escLevel1, escLevel2];
let escLevel = 0;

// Text that starts a line (first in its block, or right after a hard break)
// must not read as block syntax: "# x", "- x", "1. x", "> x", "```", "---".
const LINE_START =
  /^([ \t]*)(#{1,6}(?=[ \t]|$)|>|[-+*](?=[ \t]|$)|(\d{1,9})([.)])(?=[ \t]|$)|={2,}[ \t]*$|-{2,}[ \t]*$|```|~~~|\|)/;

function escapeLineStart(t: string): string {
  return t
    .replace(
      LINE_START,
      (_m: string, _ws: string, tok: string, num?: string, delim?: string) =>
        num ? `${num}\\${delim}` : `\\${tok}`
    )
    .replace(/^[ \t]+/, '');
}

function markLineStarts(json: JSONContent): JSONContent {
  const walk = (n: JSONContent) => {
    if (!n || !Array.isArray(n.content)) return;
    let atStart = true;
    for (const c of n.content) {
      if (c.type === 'text') {
        if (atStart) c.subwireLineStart = true;
        atStart = false;
      } else if (c.type === 'hardBreak') {
        atStart = true;
      } else {
        walk(c);
        atStart = false;
      }
    }
  };
  walk(json);
  return json;
}

function isCodeMark(m: Mark | string, codeTypes: Set<string>): boolean {
  return codeTypes.has(typeof m === 'string' ? m : m.type);
}

// The reader (the browser) decodes every entity in text once. TipTap decodes
// only &lt; &gt; &quot; &amp; and numeric ones. So text tokens are decoded
// fully right after lexing, and what TipTap would decode a second time gets
// its "&" escaped again: "&amp;lt;" stays the text "&lt;".
const ENTITY_TEST = /&(#\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);/i;
const ENTITY = /&(#\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);/gi;
const TIPTAP_ENTITY = /&(?:#\d{1,7}|#[xX][0-9a-fA-F]{1,6}|lt|gt|quot|amp);/g;
let decoder: HTMLTextAreaElement | undefined;

function decodeEntities(s: string): string {
  if (!ENTITY_TEST.test(s)) return s;
  decoder ??= document.createElement('textarea');
  const d = decoder;
  return s.replace(ENTITY, (m) => {
    d.innerHTML = m;
    return d.value;
  });
}

function decodeTextTokens(tokens: unknown[]): void {
  for (const t of tokens) {
    if (!t || typeof t !== 'object') continue;
    const tok = t as { type?: unknown; text?: unknown };
    if (tok.type === 'text' && typeof tok.text === 'string') {
      tok.text = decodeEntities(tok.text).replace(
        TIPTAP_ENTITY,
        (m) => '&amp;' + m.slice(1)
      );
    }
    for (const v of Object.values(t)) {
      if (Array.isArray(v)) decodeTextTokens(v);
    }
  }
}

/**
 * Replace the manager's text escaper with SubWire's, and make its parser
 * decode entities as the reader does (once per manager).
 */
export function installSubwireEscaper(manager?: MarkdownManager): void {
  if (!manager) return;
  const m = manager as unknown as ManagerInternals;
  if (m.subwireEscaper) return;
  m.subwireEscaper = true;
  const createLexer = m.createLexer.bind(m);
  m.createLexer = () => {
    const lexer = createLexer();
    const lex = lexer.lex.bind(lexer);
    lexer.lex = (src: string) => {
      const tokens = lex(src);
      decodeTextTokens(tokens);
      return tokens;
    };
    return lexer;
  };
  m.encodeTextForMarkdown = function (text, node, parent) {
    const inCode =
      (parent?.type && this.codeTypes.has(parent.type)) ||
      (node.marks || []).some((mk) => isCodeMark(mk, this.codeTypes));
    if (inCode) return text;
    const out = ESC[escLevel](text);
    return escLevel > 0 && node.subwireLineStart ? escapeLineStart(out) : out;
  };
}

// ---- link and image attributes ---------------------------------------------
// Written so nothing in them can end the syntax around them early. A space,
// "<" or ">" would end an address (and the rest would be read as raw HTML),
// "|" would split a table cell, and a blank line, "]" or a quote would end
// an alt text or a title. Control characters (below \x20) are encoded too.
const URL_UNSAFE = /[\s<>|\\`\x7f]|[^\x20-\uffff]/g;
const PARENS_BALANCED = /^(?:[^()]|\([^()]*\))*$/;

/** A link or image address, safe to write bare in Markdown. */
export function markdownUrl(url: string): string {
  const out = url.replace(URL_UNSAFE, (c) => encodeURIComponent(c));
  // Paired parentheses (Wikipedia links) read fine, in Torq too.
  return PARENS_BALANCED.test(out)
    ? out
    : out.replace(/[()]/g, (c) => (c === '(' ? '%28' : '%29'));
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

/** A link or image title, written in double quotes. */
export function markdownTitle(title: string): string {
  return oneLine(oneLine(title).replace(/"/g, "'").replace(/\\+$/, ''));
}

/**
 * Image alt text. marked writes it into the alt="" attribute unescaped, so
 * a double quote would end the attribute; a backtick could start code.
 */
export function markdownAlt(alt: string): string {
  return oneLine(
    oneLine(alt)
      .replace(/[[\]`]/g, '')
      .replace(/"/g, "'")
      .replace(/\\+$/, '')
  );
}

// ---- comparing documents --------------------------------------------------
// " bold " and " **bold** " look the same; compare them as the same.
function expelSpaces(nodes: NormNode[]): NormNode[] {
  const out: NormNode[] = [];
  for (const n of nodes) {
    if (
      n?.type === 'text' &&
      n.marks?.length &&
      !n.marks.some((m) => m.type === 'code')
    ) {
      const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(n.text || '');
      if (m && m[1]) out.push({ type: 'text', text: m[1] });
      if (m && m[2]) out.push({ ...n, text: m[2] });
      if (m && m[3]) out.push({ type: 'text', text: m[3] });
    } else {
      out.push(n);
    }
  }
  return out;
}

const ATTR_DEFAULTS: Record<string, unknown> = {
  start: 1,
  colspan: 1,
  rowspan: 1,
  loose: false,
};

function normalizeNode(node: JSONContent): NormNode | null {
  if (!node || typeof node !== 'object') return null;
  const o: NormNode = { type: node.type };
  if (node.text != null) o.text = node.text;
  if (node.attrs) {
    const attrs: Record<string, unknown> = { ...node.attrs };
    // An image is written as its ref when it has one (subwire-image://N or
    // a draft ref); the displayed src does not matter.
    if (node.type === 'image') {
      if (attrs.ref) attrs.src = attrs.ref;
      delete attrs.ref;
      // Compared as they are written (see markdownUrl and markdownAlt); a
      // pasted image's width and height are not written at all.
      attrs.src = markdownUrl(String(attrs.src ?? ''));
      attrs.alt = markdownAlt(String(attrs.alt ?? ''));
      attrs.title = markdownTitle(String(attrs.title ?? ''));
      delete attrs.width;
      delete attrs.height;
    }
    const a: Record<string, unknown> = {};
    for (const k of Object.keys(attrs).sort()) {
      const v = attrs[k];
      if (v == null || v === '' || ATTR_DEFAULTS[k] === v) continue;
      a[k] = v;
    }
    if (Object.keys(a).length) o.attrs = a;
  }
  if (node.marks?.length) {
    o.marks = node.marks
      .map((m) => {
        const at = Object.fromEntries(
          Object.entries((m.attrs || {}) as Record<string, unknown>)
            .filter(([k, v]) => v != null && (k === 'href' || k === 'title'))
            .map(([k, v]) => [
              k,
              k === 'href' ? markdownUrl(String(v)) : markdownTitle(String(v)),
            ])
            .filter(([, v]) => v !== '')
            .sort()
        );
        return Object.keys(at).length
          ? { type: m.type, attrs: at }
          : { type: m.type };
      })
      .sort((x, y) => (x.type < y.type ? -1 : 1));
  }
  if (node.content) {
    const c = normalizeJSON(node.content);
    if (c.length) o.content = c;
  }
  if (o.type === 'paragraph' && !o.content) return null;
  return o;
}

/** A comparable form of editor JSON (see the bridge notes above). */
export function normalizeJSON(nodes: JSONContent[]): NormNode[] {
  const out: NormNode[] = [];
  const mapped = nodes
    .map(normalizeNode)
    .filter((n): n is NormNode => n !== null);
  for (const n of expelSpaces(mapped)) {
    const prev = out[out.length - 1];
    if (
      prev &&
      prev.type === 'text' &&
      n.type === 'text' &&
      JSON.stringify(prev.marks || []) === JSON.stringify(n.marks || [])
    ) {
      prev.text = (prev.text || '') + (n.text || '');
    } else {
      out.push(n);
    }
  }
  return out;
}

// ---- writing --------------------------------------------------------------
// Serialized blocks, keyed by their JSON, so a pause in typing only
// re-serializes the blocks that changed.
const blockCache = new Map<string, string>();
const BLOCK_CACHE_MAX = 4000;

// An image with a ref is written as the ref, so its (large) src is left out.
function cacheKeyReplacer(
  this: Record<string, unknown>,
  key: string,
  value: unknown
): unknown {
  return key === 'src' && this.ref ? '' : value;
}

function serializeBlock(manager: MarkdownManager, block: JSONContent): string {
  const key = JSON.stringify(block, cacheKeyReplacer);
  const cached = blockCache.get(key);
  if (cached !== undefined) return cached;
  const want = JSON.stringify(normalizeJSON([block]));
  if (want === '[]') return ''; // empty paragraph
  let md = '';
  let ok = false;
  try {
    for (escLevel = 0; escLevel < ESC.length; escLevel++) {
      md = manager.serialize({ type: 'doc', content: [block] });
      const back = manager.parse(md).content || [];
      if (JSON.stringify(normalizeJSON(back)) === want) {
        ok = true;
        break;
      }
    }
    if (!ok) {
      escLevel = ESC.length - 1;
      md = manager.serialize({ type: 'doc', content: [block] });
    }
  } finally {
    escLevel = 0;
  }
  md = md.replace(/\n+$/, '');
  if (blockCache.size >= BLOCK_CACHE_MAX) blockCache.clear();
  blockCache.set(key, md);
  return md;
}

/**
 * The editor's document as SubWire Markdown: each top-level block with the
 * lightest escaping that parses back to the same block, joined by blank
 * lines. An empty editor gives ''.
 */
export function toSubwireMarkdown(editor: Editor): string {
  const manager = editor.markdown;
  if (!manager) return '';
  installSubwireEscaper(manager);
  const doc = markLineStarts(editor.getJSON());
  const parts: string[] = [];
  for (const block of doc.content || []) {
    const md = serializeBlock(manager, block);
    if (md) parts.push(md);
  }
  return parts.join('\n\n');
}

// ---- reading --------------------------------------------------------------

/** A transparent 1×1 GIF, shown instead of remote images (no web2 loads). */
export const BLANK_IMAGE =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/**
 * Parse stored Markdown for the editor. `resolveImage(ref)` maps
 * subwire-image://N or a draft ref to a displayable URL; the ref is kept and
 * written back unchanged.
 */
export function parseSubwireMarkdown(
  editor: Editor,
  markdown: string,
  resolveImage: (ref: string) => string | null = () => null
): JSONContent {
  const manager = editor.markdown;
  if (!manager) return { type: 'doc', content: [] };
  installSubwireEscaper(manager);
  const json = manager.parse(markdown || '');
  const walk = (n: JSONContent) => {
    if (n.type === 'image') {
      const src = String(n.attrs?.src || '');
      const url = resolveImage(src);
      if (url) {
        n.attrs = { ...n.attrs, ref: src, src: url };
      } else if (/^https?:/i.test(src)) {
        n.attrs = { ...n.attrs, ref: src, src: BLANK_IMAGE };
      } else if (src.startsWith('data:')) {
        // Inline data images stay inline, as they were published.
        n.attrs = { ...n.attrs, ref: src };
      }
    }
    (n.content || []).forEach(walk);
  };
  walk(json);
  return json;
}

const MARKDOWN_HINT =
  /^(#{1,6} |[-*+] |\d+[.)] |> |```|---\s*$)|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\s]+\)|!\[[^\]]*\]\(/m;

/** Whether pasted plain text looks like Markdown worth formatting. */
export function looksLikeMarkdown(text: string): boolean {
  return MARKDOWN_HINT.test(text);
}
