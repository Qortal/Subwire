// A plain DOM node view for "Markdown blocks": parts of an article the
// editor cannot model (tables, HTML blocks, comments). They show rendered,
// read-only, and are written back exactly as they were.
import type { NodeViewRenderer } from '@tiptap/core';
import { Marked } from 'marked';
import DOMPurify from 'dompurify';

let renderer: Marked | undefined;
let purifier: ReturnType<typeof DOMPurify> | undefined;

const LOCAL_IMAGE = /^(?:data:image\/|blob:)/i;
const SAFE_LINK = /^(?:https?:\/\/|qortal:\/\/|mailto:|#)/i;

// Nothing in a block's preview may load from the web: plain HTML only (no
// SVG or MathML), images only from data: or blob:, and no attribute that
// fetches (srcset, poster, background, style, an input's src).
function getPurifier(): ReturnType<typeof DOMPurify> {
  if (purifier) return purifier;
  // Its own instance, so these hooks never reach other DOMPurify users.
  const p = DOMPurify(window);
  p.addHook('uponSanitizeAttribute', (node, data) => {
    if (data.attrName === 'src') {
      data.keepAttr =
        node.nodeName === 'IMG' && LOCAL_IMAGE.test(data.attrValue);
    } else if (data.attrName === 'href') {
      data.keepAttr = SAFE_LINK.test(data.attrValue);
    }
  });
  p.addHook('afterSanitizeAttributes', (node) => {
    // Task list checkboxes are the only inputs an article has.
    if (node.nodeName !== 'INPUT') return;
    const checked = node.hasAttribute('checked');
    for (const { name } of Array.from(node.attributes)) {
      node.removeAttribute(name);
    }
    node.setAttribute('type', 'checkbox');
    node.setAttribute('disabled', '');
    if (checked) node.setAttribute('checked', '');
  });
  purifier = p;
  return p;
}

function renderPreview(raw: string): DocumentFragment {
  renderer ??= new Marked({ gfm: true, breaks: true });
  const html = renderer.parse(raw, { async: false }) as string;
  const fragment =
    getPurifier().sanitize(html, {
      RETURN_DOM_FRAGMENT: true,
      USE_PROFILES: { html: true },
      FORBID_TAGS: [
        'style',
        'iframe',
        'video',
        'audio',
        'source',
        'picture',
        'form',
        'button',
        'textarea',
        'select',
      ],
      FORBID_ATTR: ['style', 'srcset', 'poster', 'background'],
    }) ?? document.createDocumentFragment();
  // Images from the web show as their alt text.
  fragment.querySelectorAll('img').forEach((img) => {
    if (!LOCAL_IMAGE.test(img.getAttribute('src') || '')) {
      img.replaceWith(document.createTextNode(img.getAttribute('alt') || ''));
    }
  });
  return fragment;
}

export type EditMarkdownBlock = (pos: number, raw: string) => void;

export function createMarkdownBlockView(
  onEdit: () => EditMarkdownBlock | undefined
): NodeViewRenderer {
  return ({ node, getPos }) => {
    const dom = document.createElement('div');
    dom.setAttribute('data-markdown-block', '');
    dom.contentEditable = 'false';

    const header = document.createElement('div');
    header.className = 'markdown-block-header';
    const label = document.createElement('span');
    label.textContent = 'Markdown';
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Edit';
    header.append(label, button);

    const body = document.createElement('div');
    body.className = 'markdown-block-body';
    dom.append(header, body);

    let raw = String(node.attrs.raw || '');
    body.replaceChildren(renderPreview(raw));

    button.addEventListener('click', (event) => {
      event.preventDefault();
      const pos = typeof getPos === 'function' ? getPos() : undefined;
      if (typeof pos === 'number') onEdit()?.(pos, raw);
    });
    // The preview is not a page to browse: a click on its links stays here.
    body.addEventListener('click', (event) => {
      if ((event.target as Element | null)?.closest?.('a')) {
        event.preventDefault();
      }
    });

    return {
      dom,
      update: (updated) => {
        if (updated.type !== node.type) return false;
        const next = String(updated.attrs.raw || '');
        if (next !== raw) {
          raw = next;
          body.replaceChildren(renderPreview(raw));
        }
        return true;
      },
      stopEvent: (event) => header.contains(event.target as globalThis.Node),
      ignoreMutation: () => true,
    };
  };
}
