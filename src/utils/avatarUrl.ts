/**
 * URL of a name's QDN avatar (THUMBNAIL `qortal_avatar`).
 *
 * This is the same string qapp-core builds, so every avatar is requested
 * under a single URL and the browser can reuse it. The name is encoded so
 * names containing characters such as `#`, `?` or `/` still work.
 *
 * With `async=true` Core answers at once: if the avatar is not on the node
 * yet it returns 404 (the letter fallback shows) and starts fetching it, so
 * it shows on the next view instead of holding a request open.
 */
export const avatarUrl = (name: string): string =>
  `/arbitrary/THUMBNAIL/${encodeURIComponent(name)}/qortal_avatar?async=true`;
