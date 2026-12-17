let scrolledFor: string | null = null;

/**
 * Smoothly scrolls to an article's comments. They load in their own chunk,
 * so wait a little for them to appear. With `onceFor` (a navigation key),
 * scroll only the first time for that navigation.
 */
export function scrollToComments(onceFor?: string, tries = 20) {
  if (onceFor !== undefined) {
    if (scrolledFor === onceFor) return;
    scrolledFor = onceFor;
  }
  const section = document.getElementById('comments');
  if (section) {
    section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  if (tries > 0) setTimeout(() => scrollToComments(undefined, tries - 1), 100);
}

const FOCUS_EVENT = 'subwire-focus-comment';
let pendingFocus: string | null = null;

/**
 * Brings one comment into view and makes it glow, from anywhere on the
 * article page. Kept until the comments are there to take it.
 */
export function focusComment(C: string) {
  pendingFocus = C;
  window.dispatchEvent(new CustomEvent<string>(FOCUS_EVENT, { detail: C }));
  scrollToComments();
}

/** A comment asked for before the comments were there, once. */
export function takePendingFocus(): string | null {
  const C = pendingFocus;
  pendingFocus = null;
  return C;
}

export function onFocusComment(listener: (C: string) => void): () => void {
  const handler = (event: Event) => {
    pendingFocus = null;
    listener((event as CustomEvent<string>).detail);
  };
  window.addEventListener(FOCUS_EVENT, handler);
  return () => window.removeEventListener(FOCUS_EVENT, handler);
}
