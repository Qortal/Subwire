let hasNavigated = false;

/** Called on every page change after the first one (AppWrapper does). */
export const noteNavigation = () => {
  hasNavigated = true;
};

/**
 * Whether the app has changed page since it loaded. Until then a POP is the
 * load itself; after, a POP is Back or Forward, even to the page the app
 * opened on, whose history key stays 'default'.
 */
export const hasNavigatedSinceLoad = () => hasNavigated;
