/**
 * Smoothly scrolls to an article's comments. They load in their own chunk,
 * so wait a little for them to appear.
 */
export function scrollToComments(tries = 20) {
  const section = document.getElementById('comments');
  if (section) {
    section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  if (tries > 0) setTimeout(() => scrollToComments(tries - 1), 100);
}
