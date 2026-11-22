/** Who links here, in the words of the view: docs counted once, however many links each has. */
export function linkedFromLabel(into: readonly { doc: string }[], view: "page" | "map"): string {
  const n = new Set(into.map((l) => l.doc)).size;
  return n === 1 ? `1 ${view} links here` : `${String(n)} ${view}s link here`;
}
