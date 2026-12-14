// Links SubWire makes to itself.
//
// Core tells every app it renders the name it is published under
// (window._qdnName). The live app's links stay exactly as they have always
// been. A copy published under another name, to test a new version, links to
// itself instead, so the links, shares and alerts it makes open that copy.
// The data doesn't change with the name: identifiers come from the app name in
// AppWrapper's config, not from the name the app is published under.
import { useTestIdentifiers } from '../constants/qdn';

/** SubWire's name as its share links have always written it. */
const LIVE_LINK_NAME = 'Subwire';

interface QdnWindow {
  _qdnService?: unknown;
  _qdnName?: unknown;
}

/**
 * The name this copy is published under when it isn't SubWire's. Null on the
 * live app, on the dev server and anywhere Core didn't render the page.
 */
export function testCopyName(): string | null {
  if (typeof window === 'undefined') return null;
  const { _qdnService, _qdnName } = window as unknown as QdnWindow;
  if (_qdnService !== 'APP' || typeof _qdnName !== 'string') return null;
  const name = _qdnName.trim();
  if (!name || name.toLowerCase() === LIVE_LINK_NAME.toLowerCase()) {
    return null;
  }
  return name;
}

/** The app part of a link to this app: qortal://APP/<this>/... */
export function appLinkName(): string {
  if (useTestIdentifiers) return 'a-test-2';
  const copy = testCopyName();
  return copy ? encodeURIComponent(copy) : LIVE_LINK_NAME;
}

/** The link that opens an article in this app. */
export function articleLink(name: string, identifier: string): string {
  return `qortal://APP/${appLinkName()}/article/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`;
}

/** The link that opens a writer's page in this app. */
export function authorLink(name: string): string {
  return `qortal://APP/${appLinkName()}/author/${encodeURIComponent(name)}`;
}

/**
 * The app part of the links in Hub alerts. They have always been
 * qortal://app/subwire/..., and Hub keeps each app's alerts apart, so a test
 * copy's alerts open that copy.
 */
export function alertLinkAppName(): string {
  const copy = testCopyName();
  return copy ? encodeURIComponent(copy) : LIVE_LINK_NAME.toLowerCase();
}

/**
 * Whether the app part of a qortal:// link names this app: SubWire, or the
 * copy this page runs as. Case doesn't matter, as in Core's name lookups.
 */
export function isOwnAppName(app: string): boolean {
  let decoded = app;
  try {
    decoded = decodeURIComponent(app);
  } catch {
    // Keep the raw text if it isn't valid percent-encoding.
  }
  const lower = decoded.trim().toLowerCase();
  if (!lower) return false;
  if (lower === LIVE_LINK_NAME.toLowerCase()) return true;
  if (useTestIdentifiers && lower === 'a-test-2') return true;
  const copy = testCopyName();
  return copy !== null && lower === copy.toLowerCase();
}
