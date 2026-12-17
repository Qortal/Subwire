import { lazy, Suspense, type ComponentType } from 'react';
import { PageFallback } from '../components/PageFallback';
import { LoadErrorBoundary } from '../components/LoadErrorBoundary';

/**
 * Wraps a page so its code is loaded only when the route is first shown,
 * with a loading spinner in the meantime and a message if it fails to load.
 */
export function lazyPage(
  load: () => Promise<ComponentType>,
  options: { fullPage?: boolean } = {}
) {
  const Page = lazy(() => load().then((Component) => ({ default: Component })));

  function LazyPage() {
    return (
      <LoadErrorBoundary fullPage={options.fullPage}>
        <Suspense fallback={<PageFallback fullPage={options.fullPage} />}>
          <Page />
        </Suspense>
      </LoadErrorBoundary>
    );
  }

  return LazyPage;
}

type IdleWindow = Window & {
  requestIdleCallback?: (
    callback: () => void,
    options?: { timeout: number }
  ) => number;
};

/**
 * Loads page code in the background once the app has finished starting,
 * so the first visit to those pages doesn't wait for the network.
 */
export function prefetchWhenIdle(loaders: Array<() => Promise<unknown>>) {
  const run = () => {
    const idleWindow = window as IdleWindow;
    // The timeout makes sure it still runs if the app never goes idle
    const schedule = (callback: () => void) =>
      idleWindow.requestIdleCallback
        ? idleWindow.requestIdleCallback(callback, { timeout: 3000 })
        : window.setTimeout(callback, 1000);
    schedule(() => {
      for (const load of loaders) {
        load().catch(() => {
          // Ignore: the page loads again when it is opened
        });
      }
    });
  };

  if (document.readyState === 'complete') {
    run();
  } else {
    window.addEventListener('load', run, { once: true });
  }
}
