// Durations, in seconds, of media whose metadata DOCUMENT was already loaded
// (by the article page's players), so cards can show them without a download.
const durations = new Map<string, number>();

const key = (name: string, identifier: string) => `${name}/${identifier}`;

export function rememberMediaDuration(
  name: string | undefined,
  identifier: string | undefined,
  seconds: number | undefined
) {
  if (!name || !identifier) return;
  if (typeof seconds !== 'number' || !isFinite(seconds) || seconds <= 0) {
    return;
  }
  durations.set(key(name, identifier), seconds);
}

export function getKnownMediaDuration(
  name: string | undefined,
  identifier: string | undefined
) {
  if (!name || !identifier) return undefined;
  return durations.get(key(name, identifier));
}
