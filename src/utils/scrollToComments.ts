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
