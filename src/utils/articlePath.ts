/** The route of an article in the app, its name and identifier encoded. */
export const articlePath = (name: string, identifier: string) =>
  `/publication/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`;
