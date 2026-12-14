// Pasted HTML, made to fit an article's Markdown. Web pages, Google Docs,
// Word, LibreOffice and GitHub each mark up formatting differently (styled
// spans, mso-list paragraphs, checkbox inputs, highlighted <pre>); this turns
// them into the plain tags the editor reads, keeps tables as Markdown tables,
// and leaves out what the article cannot hold (remote images, scripts,
// styles, empty lines).
import { isAllowedLink } from './extensions';
import { markdownUrl } from './markdown';

export interface CleanedPaste {
  html: string;
  /** Images that were left out because they live elsewhere (web, files). */
  droppedImages: number;
  /** blob: images of another page, to be read while it is open. */
  blobImages: string[];
}

export interface CleanOptions {
  /**
   * Whether an image copied from an editor (it has data-ref) is one of this
   * article's own, so its ref can be kept.
   */
  isOwnImage?: (ref: string, src: string) => boolean;
}

const JUNK =
  'script, style, iframe, object, embed, link, meta, title, svg, button, input:not([type="checkbox"]), select, textarea, template, noscript, source, track, canvas, video, audio, clipboard-copy, form';
const HEADINGS = 'h1, h2, h3, h4, h5, h6';
const BLOCKS = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'DD',
  'DIV',
  'DL',
  'DT',
  'FIGCAPTION',
  'FIGURE',
  'FOOTER',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'HR',
  'LI',
  'MAIN',
  'NAV',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'TABLE',
  'UL',
]);
// Font names, as in "Courier New", "Roboto Mono" or "SFMono-Regular".
const MONOSPACE =
  /\b(?:monospace|courier|consolas|menlo|monaco|inconsolata|lucida console|source code)|mono\b/i;
// Invisible characters that only get in the way (zero-width joiners stay).
const INVISIBLE = /[\u2060\uFEFF\u00AD]/g;
// Zero-width spaces mark where words may break in Thai, Khmer, Lao and
// Burmese, so they stay between such letters; next to ASCII (Word, web
// pages) they go.
const ZERO_WIDTH_SPACES = /\u200B+/g;
const BULLET_GLYPH = /^[(]?(\d+|[a-zA-Z]|[ivxlcdmIVXLCDM]+)[.)]/;

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

function unwrap(el: Element): void {
  el.replaceWith(...Array.from(el.childNodes));
}

function removeJunk(root: ParentNode): void {
  root.querySelectorAll(JUNK).forEach((el) => el.remove());
  const doc = root instanceof Document ? root : root.ownerDocument;
  if (!doc) return;
  const walker = doc.createTreeWalker(root as Node, NodeFilter.SHOW_COMMENT);
  const comments: Node[] = [];
  while (walker.nextNode()) comments.push(walker.currentNode);
  comments.forEach((c) => c.parentNode?.removeChild(c));
  // Office namespaces: VML drawings (<v:...>) go. The others hold the
  // document's text, as <o:p>, Word's content controls (<w:sdt>: a cover
  // page's title, the table of contents) and smart tags (<st1:...>) do.
  root.querySelectorAll('*').forEach((el) => {
    const tag = el.tagName.toLowerCase();
    if (!tag.includes(':')) return;
    if (tag.startsWith('v:')) el.remove();
    else unwrap(el);
  });
}

const styleOf = (el: Element): CSSStyleDeclaration | null =>
  el instanceof HTMLElement && el.getAttribute('style') ? el.style : null;

// ---- Word: list paragraphs ------------------------------------------------
// Word writes lists as <p style="mso-list:l0 level2 lfo1"> with the bullet
// or number in a <span style="mso-list:Ignore">.
function wordListInfo(
  p: Element
): { level: number; ordered: boolean; start: number } | null {
  const style = p.getAttribute('style') || '';
  const m = /mso-list:\s*(l\d+)\s+level(\d+)/i.exec(style);
  if (!m) return null;
  const marker = Array.from(p.querySelectorAll('span')).find((s) =>
    /mso-list:\s*ignore/i.test(s.getAttribute('style') || '')
  );
  const glyph = (marker?.textContent || '').replace(/\s+/g, '');
  marker?.remove();
  const ordered = BULLET_GLYPH.test(glyph);
  const start = Number(/^\d+/.exec(glyph)?.[0] || '1');
  return { level: Number(m[2]) || 1, ordered, start };
}

function convertWordLists(doc: Document): void {
  let stack: { list: HTMLElement; level: number; ordered: boolean }[] = [];
  for (const p of Array.from(doc.body.querySelectorAll('p'))) {
    const info = wordListInfo(p);
    if (!info) continue;
    // A list paragraph right after the list continues it.
    let prev = p.previousSibling;
    while (
      prev &&
      prev.nodeType === Node.TEXT_NODE &&
      !prev.textContent?.trim()
    )
      prev = prev.previousSibling;
    if (prev !== stack[0]?.list) stack = [];
    while (stack.length && stack[stack.length - 1].level > info.level)
      stack.pop();
    let top = stack[stack.length - 1];
    if (top && top.level === info.level && top.ordered !== info.ordered) {
      stack.pop();
      top = stack[stack.length - 1];
    }
    if (!top || top.level < info.level) {
      const list = doc.createElement(info.ordered ? 'ol' : 'ul');
      if (info.ordered && info.start > 1)
        list.setAttribute('start', String(info.start));
      const parentItem = top?.list.lastElementChild;
      if (parentItem) parentItem.append(list);
      else if (stack[0]) stack[0].list.after(list);
      else p.before(list);
      if (!parentItem) stack = [];
      top = { list, level: info.level, ordered: info.ordered };
      stack.push(top);
    }
    const li = doc.createElement('li');
    li.append(...Array.from(p.childNodes));
    top.list.append(li);
    p.remove();
  }
}

// ---- styles to tags -------------------------------------------------------
function isNormalWeight(w: string): boolean {
  return (
    w === 'normal' || w === 'lighter' || (/^\d+$/.test(w) && Number(w) < 600)
  );
}

function isBoldWeight(w: string): boolean {
  return (
    w === 'bold' || w === 'bolder' || (/^\d+$/.test(w) && Number(w) >= 600)
  );
}

const fontOf = (el: Element): string =>
  (styleOf(el)?.fontFamily || el.getAttribute('face') || '').slice(0, 200);

// Whether the copied text is set in a monospace font throughout (a script
// in Courier, a site with a typewriter font): then monospace is the font,
// not code. Counted per block, so a line with some code in it is prose.
function monospaceIsTheFont(doc: Document): boolean {
  const blocks = new Map<Element | null, { all: number; mono: number }>();
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const length = (node.textContent || '').replace(/\s/g, '').length;
    const parent = node.parentElement;
    if (!length || !parent || parent.closest('pre, code, kbd, samp')) continue;
    let block: Element | null = parent;
    while (block && !BLOCKS.has(block.tagName)) block = block.parentElement;
    // The nearest element that sets a font decides.
    let font: Element | null = parent;
    while (font && !fontOf(font)) font = font.parentElement;
    const entry = blocks.get(block) || { all: 0, mono: 0 };
    entry.all += length;
    if (font && MONOSPACE.test(fontOf(font))) entry.mono += length;
    blocks.set(block, entry);
  }
  if (blocks.size < 2) return false;
  let all = 0;
  let mono = 0;
  blocks.forEach((b) => {
    all += b.all;
    if (b.mono === b.all) mono += b.all;
  });
  return mono * 2 >= all;
}

function stylesToTags(doc: Document): void {
  // A <b> that is not bold: Google Docs wraps the whole copy in one.
  doc.body.querySelectorAll('b, strong').forEach((el) => {
    const s = styleOf(el);
    if (s && isNormalWeight(s.fontWeight)) unwrap(el);
  });
  doc.body.querySelectorAll('i, em').forEach((el) => {
    const s = styleOf(el);
    if (s && s.fontStyle === 'normal') unwrap(el);
  });
  const monoFont = monospaceIsTheFont(doc);
  const styled = Array.from(doc.body.querySelectorAll('[style], font[face]'));
  for (const el of styled) {
    const s = styleOf(el);
    const tags: string[] = [];
    if (s) {
      // Headings and table headers are bold already.
      if (isBoldWeight(s.fontWeight) && !el.closest(`${HEADINGS}, th`))
        tags.push('strong');
      if (s.fontStyle === 'italic' || s.fontStyle === 'oblique')
        tags.push('em');
      const deco = `${s.textDecorationLine} ${s.textDecoration}`;
      // Links are underlined anyway.
      if (/underline/.test(deco) && !el.closest('a')) tags.push('u');
      if (/line-through/.test(deco)) tags.push('s');
      if (s.verticalAlign === 'super') tags.push('sup');
      if (s.verticalAlign === 'sub') tags.push('sub');
      // Kept for the Markdown table's column alignment.
      if (/^(TD|TH)$/.test(el.tagName) && /^(center|right)$/.test(s.textAlign))
        el.setAttribute('align', s.textAlign);
    }
    // A monospace run inside prose is inline code. Only spans and <font>:
    // a monospace paragraph or heading is the page's own font, and code
    // would drop the bold, italics and links inside it.
    if (
      !monoFont &&
      (el.tagName === 'SPAN' || el.tagName === 'FONT') &&
      MONOSPACE.test(fontOf(el)) &&
      !el.closest('pre, code, kbd, samp, a') &&
      !el.querySelector('a')
    )
      tags.push('code');
    // Line breaks typed in pre-wrap text (posts, comments, descriptions)
    // stay line breaks: ProseMirror reads them from this one property.
    const whiteSpace = s && !el.closest('pre, code') ? s.whiteSpace : '';
    el.removeAttribute('style');
    if (/pre/.test(whiteSpace))
      el.setAttribute('style', `white-space: ${whiteSpace}`);
    if (!tags.length || el.matches('img, br, hr, table, tr, ul, ol')) continue;
    // Wrap the element's content, so block elements stay blocks.
    const outer = doc.createElement(tags[0]);
    let inner = outer;
    for (const t of tags.slice(1)) {
      const next = doc.createElement(t);
      inner.append(next);
      inner = next;
    }
    inner.append(...Array.from(el.childNodes));
    el.append(outer);
  }
  // Headings are bold already; links are underlined already.
  doc.body
    .querySelectorAll(
      `${HEADINGS.split(', ')
        .map((h) => `${h} b, ${h} strong`)
        .join(', ')}`
    )
    .forEach(unwrap);
  doc.body.querySelectorAll('a u, u a').forEach((el) => {
    if (el.tagName === 'U') unwrap(el);
  });
  doc.body.querySelectorAll('a').forEach((a) => {
    const parent = a.parentElement;
    if (parent?.tagName === 'U' && parent.childNodes.length === 1)
      unwrap(parent);
  });
}

// ---- links ----------------------------------------------------------------
function fixLinks(doc: Document): void {
  doc.body.querySelectorAll('a').forEach((a) => {
    // SubWire's reader writes qortal:// links without an href.
    const qortal = a.getAttribute('data-qortal-href');
    if (qortal && !a.getAttribute('href')) a.setAttribute('href', qortal);
    const href = a.getAttribute('href') || '';
    if (!isAllowedLink(href)) unwrap(a);
  });
}

// ---- code -----------------------------------------------------------------
const LANG = /(?:^|\s)(?:language|lang|highlight-source)-([\w+#.-]+)/;

// The language is named on the code, the pre, or a wrapper that holds only
// this code (GitHub's div.highlight-source-js); a page's own wrapper with
// lang-en says nothing about it.
function codeLanguage(pre: Element): string {
  const text = (pre.textContent || '').trim();
  const code = pre.querySelector(':scope > code');
  let el: Element | null = code || pre;
  for (let i = 0; el && i < 5; i++, el = el.parentElement) {
    if (el !== code && el !== pre && (el.textContent || '').trim() !== text)
      break;
    const m = LANG.exec(el.getAttribute('class') || '');
    if (m) return m[1].toLowerCase();
  }
  return '';
}

function fixCodeBlocks(doc: Document): void {
  doc.body.querySelectorAll('pre').forEach((pre) => {
    const lang = codeLanguage(pre);
    pre.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
    // Lines copied as blocks (a div per line) end with a line break too.
    // Innermost first, so nested blocks add one break, not two.
    Array.from(pre.querySelectorAll('*'))
      .reverse()
      .forEach((el) => {
        if (BLOCKS.has(el.tagName) && !(el.textContent || '').endsWith('\n'))
          el.after('\n');
      });
    const code = doc.createElement('code');
    if (lang) code.className = `language-${lang}`;
    code.textContent = (pre.textContent || '').replace(/\n+$/, '');
    const fresh = doc.createElement('pre');
    fresh.append(code);
    pre.replaceWith(fresh);
  });
}

// ---- lists ----------------------------------------------------------------
function fixLists(doc: Document): void {
  // Google Docs puts a nested list straight inside the outer list.
  doc.body
    .querySelectorAll('ul > ul, ul > ol, ol > ul, ol > ol')
    .forEach((list) => {
      const prev = list.previousElementSibling;
      if (prev?.tagName === 'LI') prev.append(list);
    });
  // GitHub task lists: <li><input type="checkbox" checked> Done</li>.
  doc.body.querySelectorAll('ul').forEach((ul) => {
    const items = Array.from(ul.children).filter((c) => c.tagName === 'LI');
    const boxes = items.map((li) =>
      li.querySelector(
        ':scope > input[type="checkbox"], :scope > p:first-child > input[type="checkbox"]'
      )
    );
    if (!items.length || boxes.some((b) => !b)) return;
    ul.setAttribute('data-type', 'taskList');
    items.forEach((li, i) => {
      const box = boxes[i] as HTMLInputElement;
      li.setAttribute('data-type', 'taskItem');
      li.setAttribute(
        'data-checked',
        box.hasAttribute('checked') ? 'true' : 'false'
      );
      box.remove();
    });
  });
  doc.body.querySelectorAll('input').forEach((el) => el.remove());
}

// ---- images ---------------------------------------------------------------
const EMOJI = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator})/u;

// X, Discord, Facebook, WhatsApp and Gmail draw emoji as pictures with the
// emoji itself (or its :name:) as the alt text.
function emojiText(img: Element): string | null {
  const alt = (img.getAttribute('alt') || '').trim();
  if (!alt || alt.length > 40) return null;
  if (EMOJI.test(alt) && [...alt].length <= 8) return alt;
  return /emoji/i.test(img.getAttribute('class') || '') ? alt : null;
}

// Lazy-loading pages keep the real picture's address in one of these until
// it scrolls into view; src holds a blank or blurred stand-in.
const LAZY_SOURCES = [
  'data-src',
  'data-lazy-src',
  'data-original',
  'data-srcset',
  'data-lazy-srcset',
];

// A spacer: a GIF or PNG of 2×2 pixels or less, or an SVG with nothing in it.
function isBlankImage(src: string): boolean {
  const m = /^data:image\/(gif|png|svg\+xml)(;base64)?,(.*)$/is.exec(src);
  if (!m) return false;
  try {
    const type = m[1].toLowerCase();
    if (type === 'svg+xml') {
      const svg = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
      return /^\s*(<\?xml[^>]*>\s*)?<svg\b[^>]*?(\/>|>\s*<\/svg>)\s*$/i.test(
        svg
      );
    }
    if (!m[2]) return false;
    const b = atob(m[3].slice(0, 40));
    const at = (i: number) => b.charCodeAt(i);
    const be32 = (i: number) =>
      ((at(i) << 24) | (at(i + 1) << 16) | (at(i + 2) << 8) | at(i + 3)) >>> 0;
    // GIF: little-endian width and height at 6; PNG: big-endian at 16.
    const [w, h] =
      type === 'gif'
        ? b.startsWith('GIF8') && b.length >= 10
          ? [at(6) | (at(7) << 8), at(8) | (at(9) << 8)]
          : [Infinity, Infinity]
        : b.startsWith('\x89PNG') && b.length >= 24
          ? [be32(16), be32(20)]
          : [Infinity, Infinity];
    return w <= 2 && h <= 2;
  } catch {
    return false;
  }
}

// An image copied from a SubWire editor keeps its ref only when it is this
// article's: subwire-image://2 of another article is another picture, and
// another page's draft images aren't in this one's store. Without the ref,
// the picture itself is used.
function checkImageRefs(doc: Document, options: CleanOptions): void {
  doc.body.querySelectorAll('img[data-ref]').forEach((img) => {
    const ref = img.getAttribute('data-ref') || '';
    const src = img.getAttribute('src') || '';
    if (!ref || !options.isOwnImage?.(ref, src))
      img.removeAttribute('data-ref');
  });
}

function dropRemoteImages(doc: Document): number {
  let dropped = 0;
  doc.body.querySelectorAll('img').forEach((img) => {
    // One of this article's images (checkImageRefs), kept as it is.
    if (img.hasAttribute('data-ref')) return;
    const emoji = emojiText(img);
    if (emoji) {
      img.replaceWith(emoji);
      return;
    }
    const src = img.getAttribute('src') || '';
    // The real picture of a lazy-loading page is on the web; a spacer is
    // not a picture at all.
    const lazy = LAZY_SOURCES.some((a) => img.hasAttribute(a));
    if ((lazy && (!src || /^data:/i.test(src))) || isBlankImage(src)) {
      if (lazy) dropped++;
      img.remove();
      return;
    }
    if (/^data:image\//i.test(src) || /^blob:/i.test(src)) return;
    if (src && !/^data:/i.test(src)) dropped++;
    img.remove();
  });
  return dropped;
}

// ---- tables ---------------------------------------------------------------
function escapeCell(text: string): string {
  return text
    .replace(/\\(?=[!-/:-@[-`{-~])/g, '\\\\')
    .replace(/([|*_`[\]])/g, '\\$1')
    .replace(/<(?=[a-zA-Z/!?])/g, '\\<');
}

function wrapInline(md: string, open: string, close = open): string {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(md);
  if (!m || !m[2]) return md;
  return `${m[1]}${open}${m[2]}${close}${m[3]}`;
}

function inlineMarkdown(node: Node, counter: { dropped: number }): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return escapeCell((node.textContent || '').replace(/\s+/g, ' '));
  }
  if (!(node instanceof Element)) return '';
  const inner = () =>
    Array.from(node.childNodes)
      .map((c) => inlineMarkdown(c, counter))
      .join('');
  switch (node.tagName) {
    case 'BR':
      return '<br>';
    case 'IMG':
      counter.dropped++;
      return '';
    case 'STRONG':
    case 'B':
      return wrapInline(inner(), '**');
    case 'EM':
    case 'I':
      return wrapInline(inner(), '*');
    case 'S':
    case 'DEL':
    case 'STRIKE':
      return wrapInline(inner(), '~~');
    case 'U':
      return wrapInline(inner(), '<u>', '</u>');
    case 'SUP':
      return wrapInline(inner(), '<sup>', '</sup>');
    case 'SUB':
      return wrapInline(inner(), '<sub>', '</sub>');
    case 'CODE': {
      // The table splits cells before the code is read: a "|" stays in
      // the cell only after an odd number of backslashes.
      const text = (node.textContent || '')
        .replace(/\s+/g, ' ')
        .replace(
          /(\\*)\|/g,
          (_m, bs: string) => `${bs}${bs.length % 2 ? '\\\\' : '\\'}|`
        );
      if (!text.trim()) return text;
      // A fence longer than any run of backticks inside, so none ends it;
      // spaces keep a backtick at either end apart from the fence (one
      // space on each side is dropped again when it is read).
      const run = Math.max(
        0,
        ...(text.match(/`+/g) || []).map((r) => r.length)
      );
      const fence = '`'.repeat(run + 1);
      const pad = run || /^ .* $/.test(text) ? ' ' : '';
      return `${fence}${pad}${text}${pad}${fence}`;
    }
    case 'A': {
      const href = node.getAttribute('href') || '';
      const text = inner();
      if (!text.trim() || !isAllowedLink(href)) return text;
      return `[${text}](${markdownUrl(href)})`;
    }
    default: {
      const text = inner();
      // Paragraphs inside a cell become line breaks.
      return BLOCKS.has(node.tagName) && node.nextElementSibling
        ? `${text}<br>`
        : text;
    }
  }
}

function cellAlign(cell: Element): string {
  const a = (cell.getAttribute('align') || '').toLowerCase();
  return a === 'center' || a === 'right' || a === 'left' ? a : '';
}

// Tables used for layout (lists, headings, code or several paragraphs in a
// cell, or one cell boxing a note) are not data: their content is kept,
// without the table.
function isLayoutTable(table: Element): boolean {
  const cells = Array.from(table.querySelectorAll('td, th'));
  if (cells.filter((c) => c.closest('table') === table).length < 2) return true;
  return cells.some(
    (cell) =>
      !!cell.querySelector(
        'table, ul, ol, pre, blockquote, hr, h1, h2, h3, h4, h5, h6'
      ) || cell.querySelectorAll('p, div').length > 3
  );
}

function tablesToMarkdown(doc: Document): number {
  const counter = { dropped: 0 };
  // One table at a time, outermost first: unwrapping a layout table brings
  // the tables inside it (a newsletter's data tables) to the top.
  let table: Element | null;
  while ((table = doc.body.querySelector('table'))) {
    const rows = Array.from(table.querySelectorAll('tr')).filter(
      (tr) => tr.closest('table') === table
    );
    if (!rows.length || isLayoutTable(table)) {
      const parts = Array.from(table.querySelectorAll('td, th'))
        .filter((c) => c.closest('table') === table)
        .map((c) => {
          const div = doc.createElement('div');
          div.append(...Array.from(c.childNodes));
          return div;
        });
      table.replaceWith(...parts);
      continue;
    }
    const cells = rows.map((tr) =>
      Array.from(tr.children).filter(
        (c) => c.tagName === 'TD' || c.tagName === 'TH'
      )
    );
    const width = Math.max(...cells.map((r) => r.length));
    if (!width) {
      table.remove();
      continue;
    }
    const text = cells.map((row) => {
      const out = row.map((c) =>
        inlineMarkdown(c, counter)
          .replace(/(<br>\s*)+$/, '')
          .trim()
      );
      while (out.length < width) out.push('');
      return out;
    });
    const aligns = Array.from({ length: width }, (_, i) => {
      const a = cellAlign(
        cells[0][i] || cells[1]?.[i] || doc.createElement('td')
      );
      return a === 'center'
        ? ':---:'
        : a === 'right'
          ? '---:'
          : a === 'left'
            ? ':---'
            : '---';
    });
    const line = (r: string[]) => `| ${r.join(' | ')} |`;
    const md = [
      line(text[0]),
      `| ${aligns.join(' | ')} |`,
      ...text.slice(1).map(line),
    ].join('\n');
    const block = doc.createElement('div');
    block.setAttribute('data-markdown-block', '');
    block.setAttribute('data-raw', md);
    table.replaceWith(block);
  }
  return counter.dropped;
}

// ---- empty lines and invisible characters ---------------------------------
function removeInvisible(doc: Document): void {
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const t = walker.currentNode;
    const text = t.textContent || '';
    const clean = text
      .replace(INVISIBLE, '')
      .replace(ZERO_WIDTH_SPACES, (run: string, at: number, all: string) => {
        const near = [
          all.charCodeAt(at - 1),
          all.charCodeAt(at + run.length),
        ].filter((c) => !Number.isNaN(c));
        return near.length && near.every((c) => c > 0x7f) ? run : '';
      });
    if (clean !== text) t.textContent = clean;
  }
}

const isBlank = (el: Element) =>
  !(el.textContent || '').replace(/[\s\u00A0]/g, '') &&
  !el.querySelector('img, hr, [data-markdown-block], input');

function removeEmptyLines(doc: Document): void {
  doc.body
    .querySelectorAll('p, div, h1, h2, h3, h4, h5, h6, li, blockquote')
    .forEach((el) => {
      if (
        el.isConnected &&
        !el.hasAttribute('data-markdown-block') &&
        isBlank(el)
      )
        el.remove();
    });
  // Line breaks between blocks (Google Docs' empty lines, the trailing
  // Apple-interchange-newline) would become empty paragraphs.
  doc.body.querySelectorAll('br').forEach((br) => {
    const parent = br.parentElement;
    if (!parent) return;
    const isBlockSide = (n: ChildNode | null) => {
      while (n && n.nodeType === Node.TEXT_NODE && !n.textContent?.trim())
        n = n.previousSibling;
      return !n || (n instanceof Element && BLOCKS.has(n.tagName));
    };
    const next = (() => {
      let n = br.nextSibling;
      while (n && n.nodeType === Node.TEXT_NODE && !n.textContent?.trim())
        n = n.nextSibling;
      return n;
    })();
    const nextIsBlock =
      !next || (next instanceof Element && BLOCKS.has(next.tagName));
    if (
      br.classList.contains('Apple-interchange-newline') ||
      (parent === doc.body && isBlockSide(br.previousSibling) && nextIsBlock)
    ) {
      br.remove();
    }
  });
}

// A Markdown block is kept exactly as written and published as it is, so
// one is only taken from an editor's own copy (ProseMirror marks those with
// data-pm-slice). From anywhere else it could carry any HTML.
function removeForeignBlocks(doc: Document): void {
  if (doc.querySelector('[data-pm-slice]')) return;
  doc.body
    .querySelectorAll('[data-markdown-block]')
    .forEach((el) => el.remove());
}

/** Clean pasted (or dropped) HTML for the article editor. */
export function cleanPastedHtml(
  html: string,
  options: CleanOptions = {}
): CleanedPaste {
  const doc = parse(html);
  removeJunk(doc);
  removeForeignBlocks(doc);
  checkImageRefs(doc, options);
  convertWordLists(doc);
  fixLinks(doc);
  stylesToTags(doc);
  fixCodeBlocks(doc);
  fixLists(doc);
  let droppedImages = dropRemoteImages(doc);
  droppedImages += tablesToMarkdown(doc);
  removeInvisible(doc);
  removeEmptyLines(doc);
  const blobImages = Array.from(doc.body.querySelectorAll('img'))
    .filter((img) => !img.hasAttribute('data-ref'))
    .map((img) => img.getAttribute('src') || '')
    .filter((src) => /^blob:/i.test(src));
  return {
    html: doc.body.innerHTML,
    droppedImages,
    blobImages: Array.from(new Set(blobImages)),
  };
}

/** What pasted HTML holds, to choose between it, files and Markdown. */
export function describePastedHtml(html: string): {
  hasText: boolean;
  /** Only divs, spans and line breaks: a code editor or plain text. */
  plainMarkup: boolean;
  images: { alt: string }[];
} {
  if (!html) return { hasText: false, plainMarkup: true, images: [] };
  const doc = parse(html);
  removeJunk(doc);
  const hasText = !!(doc.body.textContent || '').replace(
    /[\s\u00A0\u200B\uFEFF]/g,
    ''
  );
  const plainMarkup = Array.from(doc.body.querySelectorAll('*')).every((el) =>
    ['DIV', 'SPAN', 'BR', 'FONT'].includes(el.tagName)
  );
  // The page's alt text, as one line of a sensible length.
  const images = Array.from(doc.body.querySelectorAll('img')).map((img) => ({
    alt: (img.getAttribute('alt') || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 250),
  }));
  return { hasText, plainMarkup, images };
}

/** The friendly notice shown when pasted images could not be added. */
export function droppedImagesNotice(count: number): string {
  const what =
    count === 1 ? "1 image wasn't added" : `${count} images weren't added`;
  const it = count === 1 ? 'the image' : 'each image';
  // Phones have no right-click, and Google Docs has no Copy image.
  return `${what}: pictures copied along with text can't be added that way. Copy ${it} by itself (right-click or long-press, Copy image), or save it and add it with the image button.`;
}
