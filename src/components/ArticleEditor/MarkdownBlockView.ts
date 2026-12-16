// A plain DOM node view for "Markdown blocks": parts of an article the
// editor cannot model (tables, HTML blocks, comments). They show rendered,
// read-only, and are written back exactly as they were.
import type { NodeViewRenderer } from '@tiptap/core';
import { Marked } from 'marked';
import DOMPurify from 'dompurify';

let renderer: Marked | undefined;

function renderPreview(raw: string): DocumentFragment {
  renderer ??= new Marked({ gfm: true, breaks: true });
  const html = renderer.parse(raw, { async: false }) as string;
  const fragment =
    DOMPurify.sanitize(html, {
      RETURN_DOM_FRAGMENT: true,
      FORBID_TAGS: ['style', 'iframe', 'video', 'audio', 'source', 'picture'],
      FORBID_ATTR: ['style', 'srcset'],
    }) ?? document.createDocumentFragment();
  // No remote loads: only local images are shown.
  fragment.querySelectorAll('img').forEach((img) => {
    const src = img.getAttribute('src') || '';
    if (!/^(data:|blob:)/i.test(src)) {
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
