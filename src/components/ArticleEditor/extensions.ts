// The article editor's schema: TipTap's StarterKit plus SubWire's Markdown
// rules, so articles read and write the Markdown the reader and Torq expect.
import {
  Extension,
  Node as TiptapNode,
  type AnyExtension,
  type JSONContent,
  type MarkdownParseHelpers,
  type MarkdownRendererHelpers,
  type MarkdownToken,
  type RenderContext,
} from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';
import HardBreak from '@tiptap/extension-hard-break';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import Paragraph from '@tiptap/extension-paragraph';
import Heading from '@tiptap/extension-heading';
import CodeBlock from '@tiptap/extension-code-block';
import Superscript from '@tiptap/extension-superscript';
import Subscript from '@tiptap/extension-subscript';
import {
  BulletList,
  OrderedList,
  TaskList,
  TaskItem,
} from '@tiptap/extension-list';
import { Placeholder, CharacterCount } from '@tiptap/extensions';
import { Marked, type marked } from 'marked';
import {
  installSubwireEscaper,
  markdownAlt,
  markdownTitle,
  markdownUrl,
} from './markdown';
import {
  createMarkdownBlockView,
  type EditMarkdownBlock,
} from './MarkdownBlockView';

const children = (node: JSONContent): JSONContent[] =>
  Array.isArray(node.content) ? node.content : [];

// Kept as inline HTML, which marked renders.
const SubwireSuperscript = Superscript.extend({
  renderMarkdown: (node: JSONContent, h: MarkdownRendererHelpers) =>
    `<sup>${h.renderChildren(children(node))}</sup>`,
});
const SubwireSubscript = Subscript.extend({
  renderMarkdown: (node: JSONContent, h: MarkdownRendererHelpers) =>
    `<sub>${h.renderChildren(children(node))}</sub>`,
});

// A line break is a plain newline: the reader uses `breaks: true` and Torq
// turns "\n" into <br>; neither shows "  " or "\" at line ends.
const SubwireHardBreak = HardBreak.extend({
  renderMarkdown: (
    _node: JSONContent,
    _h: MarkdownRendererHelpers,
    ctx: RenderContext
  ) =>
    ctx?.parentType === 'heading' && Number(ctx?.meta?.parentAttrs?.level) > 2
      ? ' '
      : '\n',
});

// Images are inline, so a paragraph holding only an image stays a paragraph.
// Empty paragraphs (Enter twice) vanish in the reader; nothing is written.
const SubwireParagraph = Paragraph.extend({
  parseMarkdown: (token: MarkdownToken, h: MarkdownParseHelpers) =>
    h.createNode('paragraph', undefined, h.parseInline(token.tokens || [])),
  renderMarkdown: (node: JSONContent, h: MarkdownRendererHelpers) => {
    const content = children(node);
    return content.length ? h.renderChildren(content) : '';
  },
});

// Headings with line breaks come from underlined headings ("Title\n===");
// they are written back the same way. "#" headings cannot hold a break.
const SubwireHeading = Heading.extend({
  // Above HardBreak, so its keys are asked first.
  priority: 101,
  renderMarkdown: (node: JSONContent, h: MarkdownRendererHelpers) => {
    const level = Number(node.attrs?.level) || 1;
    const content = children(node);
    if (!content.length) return '';
    const hasBreak = content.some((n) => n.type === 'hardBreak');
    if (hasBreak && level <= 2) {
      return `${h.renderChildren(content)}\n${level === 1 ? '===' : '---'}`;
    }
    return `${'#'.repeat(level)} ${h.renderChildren(content)}`;
  },
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      // No line breaks in headings.
      'Shift-Enter': () => this.editor.isActive('heading'),
      'Mod-Enter': () => this.editor.isActive('heading'),
    };
  },
}).configure({ levels: [1, 2, 3, 4, 5, 6] });

// A fence longer than any backtick run inside the code.
const SubwireCodeBlock = CodeBlock.extend({
  renderMarkdown: (node: JSONContent) => {
    const code = children(node)
      .map((c) => c.text || '')
      .join('');
    const runs = code.match(/`{3,}/g) || [];
    const fence = '`'.repeat(Math.max(3, ...runs.map((r) => r.length + 1)));
    return `${fence}${node.attrs?.language || ''}\n${code}\n${fence}`;
  },
});

// Lists keep marked's "loose" flag (blank lines between items), and ordered
// lists are tokenized by marked itself, like the reader does.
const looseAttr = {
  loose: {
    default: false,
    parseHTML: (el: HTMLElement) => el.hasAttribute('data-loose'),
    renderHTML: (a: Record<string, unknown>) =>
      a.loose ? { 'data-loose': '' } : {},
  },
};
const renderList = (node: JSONContent, h: MarkdownRendererHelpers) =>
  node.content
    ? h.renderChildren(node.content, node.attrs?.loose ? '\n\n' : '\n')
    : '';

const SubwireBulletList = BulletList.extend({
  addAttributes() {
    return { ...this.parent?.(), ...looseAttr };
  },
  parseMarkdown: (token: MarkdownToken, h: MarkdownParseHelpers) => {
    if (token.type !== 'list' || token.ordered) return [];
    return {
      type: 'bulletList',
      attrs: { loose: !!token.loose },
      content: token.items ? h.parseChildren(token.items) : [],
    };
  },
  renderMarkdown: renderList,
});

const SubwireOrderedList = OrderedList.extend({
  addAttributes() {
    return { ...this.parent?.(), ...looseAttr };
  },
  markdownTokenizer: {
    name: 'orderedList',
    level: 'block',
    start: () => -1,
    tokenize: () => undefined,
  },
  parseMarkdown: (token: MarkdownToken, h: MarkdownParseHelpers) => {
    if (token.type !== 'list' || !token.ordered) return [];
    const attrs: Record<string, unknown> = { loose: !!token.loose };
    if (token.start && token.start !== 1) attrs.start = token.start;
    return {
      type: 'orderedList',
      attrs,
      content: token.items ? h.parseChildren(token.items) : [],
    };
  },
  renderMarkdown: renderList,
});

const BARE_OK = /^https?:\/\/[^\s<>()[\]]+$/i;
export const isAllowedLink = (url: string) => /^(https?:|qortal:)/i.test(url);

// linkify's state is shared by every editor. TipTap's Link registers the
// qortal:// scheme when an editor is created and resets linkify when one is
// destroyed, so the Write page's editor, closing after the Edit page's had
// opened, dropped qortal:// from it. Register once and never reset.
let linkSchemesRegistered = false;

const SubwireLink = Link.extend({
  onCreate(event) {
    if (linkSchemesRegistered) return;
    linkSchemesRegistered = true;
    this.parent?.(event);
  },
  onDestroy() {},
  // Typing at the end of a link does not extend it.
  inclusive() {
    return false;
  },
  renderMarkdown: (
    node: JSONContent,
    h: MarkdownRendererHelpers,
    ctx: RenderContext
  ) => {
    const href = String(node.attrs?.href ?? '');
    const title = markdownTitle(String(node.attrs?.title ?? ''));
    const text = h.renderChildren(node);
    // Bare URLs stay bare, the way authors typed them; both readers link them.
    if (!title && ctx?.meta?.markText === href && BARE_OK.test(href)) {
      return text;
    }
    const url = markdownUrl(href);
    return title ? `[${text}](${url} "${title}")` : `[${text}](${url})`;
  },
}).configure({
  openOnClick: false,
  autolink: true,
  linkOnPaste: true,
  protocols: ['qortal'],
  isAllowedUri: (url: string) => isAllowedLink(url),
  HTMLAttributes: { rel: 'noopener noreferrer', target: null },
});

// Inline images, as marked renders them. `src` is what the editor shows;
// `ref` keeps subwire-image://N or a draft image ref, which is what is saved.
const SubwireImage = Image.extend({
  draggable: true,
  addAttributes() {
    return {
      ...this.parent?.(),
      ref: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-ref'),
        renderHTML: (a: Record<string, unknown>) =>
          a.ref ? { 'data-ref': a.ref } : {},
      },
    };
  },
  renderMarkdown: (node: JSONContent) => {
    const src = markdownUrl(String(node.attrs?.ref || node.attrs?.src || ''));
    const alt = markdownAlt(String(node.attrs?.alt || ''));
    const title = markdownTitle(String(node.attrs?.title || ''));
    return title ? `![${alt}](${src} "${title}")` : `![${alt}](${src})`;
  },
}).configure({ inline: true, allowBase64: true });

const trimRaw = (token: MarkdownToken) =>
  String(token.raw || '').replace(/\n+$/, '');

interface MarkdownBlockOptions {
  onEdit: () => EditMarkdownBlock | undefined;
}

// Block HTML, comments and tables become an atom that shows a rendered
// preview and writes its source back verbatim.
const MarkdownBlock = TiptapNode.create<MarkdownBlockOptions>({
  name: 'markdownBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  addOptions() {
    return { onEdit: () => undefined };
  },
  addAttributes() {
    return {
      raw: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-raw') || '',
        renderHTML: (a: Record<string, unknown>) => ({ 'data-raw': a.raw }),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-markdown-block]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', { ...HTMLAttributes, 'data-markdown-block': '' }];
  },
  addNodeView() {
    return createMarkdownBlockView(() => this.options.onEdit());
  },
  markdownTokenName: 'html',
  parseMarkdown: (token: MarkdownToken, h: MarkdownParseHelpers) =>
    token.block ? h.createNode('markdownBlock', { raw: trimRaw(token) }) : [],
  renderMarkdown: (node: JSONContent) => String(node.attrs?.raw || ''),
});

// Tables are kept as Markdown blocks (no table editing).
const MarkdownTableFallback = TiptapNode.create({
  name: 'markdownTableFallback',
  group: 'block',
  atom: true,
  parseHTML() {
    return [];
  },
  renderHTML() {
    return ['div'];
  },
  markdownTokenName: 'table',
  parseMarkdown: (token: MarkdownToken, h: MarkdownParseHelpers) =>
    h.createNode('markdownBlock', { raw: trimRaw(token) }),
});

// Installs the SubWire escaper on the editor's Markdown manager.
const SubwireMarkdownBridge = Extension.create({
  name: 'subwireMarkdownBridge',
  onCreate() {
    installSubwireEscaper(this.editor.markdown);
  },
});

interface SubwireKeysOptions {
  onLink: () => void;
  onSave: () => void;
  onToggleSource: () => void;
}

const SubwireKeys = Extension.create<SubwireKeysOptions>({
  name: 'subwireKeys',
  addOptions() {
    return { onLink: () => {}, onSave: () => {}, onToggleSource: () => {} };
  },
  addKeyboardShortcuts() {
    return {
      'Mod-k': () => {
        this.options.onLink();
        return true;
      },
      'Mod-s': () => {
        this.options.onSave();
        return true;
      },
      'Mod-Shift-m': () => {
        this.options.onToggleSource();
        return true;
      },
    };
  },
});

export interface SubwireExtensionOptions {
  placeholder: string;
  onLinkShortcut?: () => void;
  onSaveShortcut?: () => void;
  onToggleSource?: () => void;
  onEditMarkdownBlock?: EditMarkdownBlock;
}

export function createSubwireExtensions(
  opts: SubwireExtensionOptions
): AnyExtension[] {
  return [
    StarterKit.configure({
      hardBreak: false,
      paragraph: false,
      link: false,
      heading: false,
      bulletList: false,
      orderedList: false,
      codeBlock: false,
      underline: {}, // kept so legacy <u> still parses (no toolbar button)
      trailingNode: false,
    }),
    SubwireHeading,
    SubwireCodeBlock,
    SubwireBulletList,
    SubwireOrderedList,
    SubwireHardBreak,
    SubwireParagraph,
    SubwireLink,
    SubwireImage,
    SubwireSuperscript,
    SubwireSubscript,
    // A new Marked instance: markedOptions are set on it, and the global
    // marked the reader uses stays unchanged.
    Markdown.configure({
      marked: new Marked() as unknown as typeof marked,
      markedOptions: { gfm: true, breaks: true },
    }),
    SubwireMarkdownBridge,
    MarkdownBlock.configure({ onEdit: () => opts.onEditMarkdownBlock }),
    MarkdownTableFallback,
    TaskList,
    TaskItem.configure({ nested: true }),
    Placeholder.configure({ placeholder: opts.placeholder }),
    CharacterCount,
    SubwireKeys.configure({
      onLink: () => opts.onLinkShortcut?.(),
      onSave: () => opts.onSaveShortcut?.(),
      onToggleSource: () => opts.onToggleSource?.(),
    }),
  ];
}
