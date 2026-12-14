import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { processLinks } from './processLinks';
import { setArticleImageAttributes } from './articleImages';

/**
 * Turns article Markdown into HTML that is safe to put in the page.
 *
 * Articles are written by anyone, and Markdown lets authors include raw HTML
 * and links with any scheme. Everything is passed through DOMPurify with an
 * article allow-list: script, event handlers, iframes, forms and inline
 * styles are dropped, links keep only http(s), qortal://, mailto: and
 * #anchors, and images keep only data:image, blob: (article images) and
 * Qortal resource paths. Hub doesn't load images from other sites, and
 * srcset, poster and background are dropped so nothing else can either.
 */

const SAFE_LINK = /^(?:https?:\/\/|qortal:\/\/|mailto:|#)/i;
const SAFE_IMAGE = /^(?:data:image\/|blob:|\/arbitrary\/)/i;
const QORTAL_LINK = /^qortal:\/\//i;

// A separate instance, so these hooks never affect other DOMPurify users.
const purifier = DOMPurify(window);

purifier.addHook('uponSanitizeAttribute', (node, data) => {
  const value = data.attrValue;
  if (data.attrName === 'href') {
    data.keepAttr = SAFE_LINK.test(value);
  } else if (data.attrName === 'src') {
    data.keepAttr = node.nodeName === 'IMG' && SAFE_IMAGE.test(value);
  } else if (data.attrName === 'data-qortal-href') {
    data.keepAttr = QORTAL_LINK.test(value);
  }
});

purifier.addHook('afterSanitizeAttributes', (node) => {
  // The only inputs an article has are the checkboxes of Markdown task
  // lists ("- [x] done"). Whatever an author writes, an input ends up as a
  // disabled checkbox that keeps only its checked state.
  if (node.nodeName === 'INPUT') {
    const checked = node.hasAttribute('checked');
    for (const { name } of Array.from(node.attributes)) {
      node.removeAttribute(name);
    }
    node.setAttribute('type', 'checkbox');
    node.setAttribute('disabled', '');
    if (checked) node.setAttribute('checked', '');
    return;
  }
  if (node.nodeName === 'IMG') {
    setArticleImageAttributes(node);
    return;
  }
  if (node.nodeName !== 'A') return;
  const href = node.getAttribute('href');
  // Markdown links to qortal:// work like bare qortal:// links: the page's
  // click handler opens them through Hub. Without the href, Core's q-apps.js
  // doesn't open them a second time (and doesn't break on use-group links).
  if (href && QORTAL_LINK.test(href)) {
    node.setAttribute('data-qortal-href', href);
    node.removeAttribute('href');
  } else if (href) {
    // A link that shows one address must not do something else on click.
    node.removeAttribute('data-qortal-href');
  }
  if (node.hasAttribute('data-qortal-href')) {
    node.setAttribute('style', 'cursor:pointer;');
  }
  if (node.getAttribute('target')) {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  }
});

const SANITIZE_CONFIG = {
  USE_PROFILES: { html: true },
  // DOMPurify's default URI rule, plus qortal: and blob:, which it would
  // drop. It is also applied to plain attribute values, so it must stay as
  // loose as the default. The hook above is the strict check for href and
  // src; data:image is allowed on images by DOMPurify itself.
  ALLOWED_URI_REGEXP:
    /^(?:(?:(?:f|ht)tps?|mailto|tel|callto|sms|cid|xmpp|matrix|qortal|blob):|[^a-z]|[a-z+.-]+(?:[^a-z+.:-]|$))/i,
  ADD_ATTR: ['target'],
  FORBID_TAGS: ['style', 'form', 'button', 'textarea', 'select'],
  FORBID_ATTR: ['style', 'srcset', 'poster', 'background'],
};

export function sanitizeArticleHtml(html: string): string {
  return purifier.sanitize(html, SANITIZE_CONFIG) as string;
}

// The last result, so a page that renders again with the same text (an
// unrelated state change, or a preview while the author edits the title)
// doesn't parse and sanitize the whole article again.
let lastMarkdown: string | undefined;
let lastHtml = '';

export function renderArticleHtml(markdown: string): string {
  if (markdown === lastMarkdown) return lastHtml;
  const html = marked.parse(markdown, {
    breaks: true, // Support line breaks
    gfm: true, // GitHub Flavored Markdown
    async: false,
  });
  lastHtml = sanitizeArticleHtml(processLinks(html));
  lastMarkdown = markdown;
  return lastHtml;
}
