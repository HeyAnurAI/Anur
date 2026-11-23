import type { SectionTree } from "@anur/core";

/** A section that matches ⌘F on the map: by its name, or only in its own text. */
export type MapHit = { index: number; kind: "name" | "text" };

/** The doc's sections that hold `query`, in the doc's order; matching ignores case. */
export function mapMatches(tree: SectionTree, text: string, query: string): MapHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const out: MapHit[] = [];
  for (const s of tree.sections) {
    const name = (s.path.at(-1) ?? "").toLowerCase();
    const own = text.slice(s.headingRange?.to ?? s.ownRange.from, s.ownRange.to).toLowerCase();
    if (name.includes(q)) out.push({ index: s.index, kind: "name" });
    else if (own.includes(q)) out.push({ index: s.index, kind: "text" });
  }
  return out;
}

/** Which hit to go to: "start" the first at or after `from`, else the next or previous. */
export function stepHit(hits: readonly MapHit[], at: number, go: "start" | 1 | -1, from: number) {
  if (hits.length === 0) return -1;
  if (go === "start" || at < 0)
    return Math.max(
      0,
      hits.findIndex((h) => h.index >= from),
    );
  return (at + go + hits.length) % hits.length;
}
