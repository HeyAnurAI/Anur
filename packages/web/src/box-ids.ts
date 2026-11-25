/**
 * Each box's ID through edits, so where it was dragged and what's said about
 * it stay with it. The desktop keeps these in `.anur/`; here they are the map's own.
 */
import type { SectionNode } from "@anur/core";

export type Kept = { id: string; path: string[]; from: number };

export const TITLE_ID = "title";

/**
 * A box keeps its ID by its path, then by its place in the text (a rename),
 * then by its name when only one could be it (a move).
 */
export function nextBoxes(
  was: readonly Kept[],
  sections: readonly SectionNode[],
  mapped: (from: number) => number,
  mint: () => string,
): Kept[] {
  const left = new Set(was.filter((k) => k.id !== TITLE_ID));
  const ids: (string | null)[] = sections.map((s) => (s.index === 0 ? TITLE_ID : null));
  const from = (s: SectionNode) => s.headingRange?.from ?? 0;
  const take = (match: (k: Kept, s: SectionNode) => boolean, only = false) => {
    sections.forEach((s, i) => {
      if (ids[i]) return;
      const found = [...left].filter((k) => match(k, s));
      const kept = found[0];
      if (!kept || (only && found.length > 1)) return;
      ids[i] = kept.id;
      left.delete(kept);
    });
  };
  const key = (path: readonly string[]) => path.join("\u0000");
  // Two of one name under one parent: the one still in its place first.
  take((k, s) => key(k.path) === key(s.path) && mapped(k.from) === from(s));
  take((k, s) => key(k.path) === key(s.path));
  take((k, s) => mapped(k.from) === from(s));
  take((k, s) => k.path.at(-1) === s.path.at(-1), true);
  return sections.map((s, i) => ({ id: ids[i] ?? mint(), path: s.path, from: from(s) }));
}
