/**
 * Where a file's view was left, as the map keeps its own: by tab and file, and by the file
 * alone as its latest, so a new tab on it opens where it was. Kept while Anur runs. `kind`
 * keeps one view's place apart from another's on the same file.
 */
const places = new Map<string, unknown>();

export function placeOf(kind: string, tabKey: string, path: string): unknown {
  return places.get(`${kind}\u0000${tabKey}`) ?? places.get(`${kind}\u0000${path}`);
}

export function keepPlace(kind: string, tabKey: string, path: string, place: unknown): void {
  places.set(`${kind}\u0000${tabKey}`, place);
  places.set(`${kind}\u0000${path}`, place);
}
