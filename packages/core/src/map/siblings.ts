import type { SectionTree } from "../sections/tree.ts";

/** One key per section: its heading path, and which of its namesakes it is. */
export function keysOf(tree: SectionTree): string[] {
  const seen = new Map<string, number>();
  return tree.sections.map((s) => {
    const path = s.path.join("\u0000");
    const n = seen.get(path) ?? 0;
    seen.set(path, n + 1);
    return `${path}\u0001${String(n)}`;
  });
}

/**
 * A section moved among its siblings, as reordering it on the map does: its
 * heading, text and subsections go before another sibling, or after the
 * last. The blank lines between siblings stay where they were.
 */
export type Span = { from: number; to: number };

/**
 * The edit that puts sibling `move` at position `to` among `siblings` (their
 * subtree ranges, in page order, back to back); null when nothing moves.
 * `tight` for bullets, which sit a line apart where headings sit a blank line apart.
 */
export function moveSibling(
  text: string,
  siblings: readonly Span[],
  move: number,
  to: number,
  tight = false,
): { from: number; to: number; insert: string } | null {
  const n = siblings.length;
  if (move < 0 || move >= n || to < 0 || to >= n || move === to) return null;
  const parts = siblings.map((s) => {
    const all = text.slice(s.from, s.to);
    const core = all.replace(/\s+$/, "");
    return { core, gap: all.slice(core.length) };
  });
  const order = parts.map((_, i) => i);
  order.splice(move, 1);
  order.splice(to, 0, move);
  // Gaps stay by position; the file end, with no line break, gets a blank line mid-doc.
  const insert = order
    .map((i, at) => {
      const gap = parts[at]?.gap ?? "";
      const core = parts[i]?.core ?? "";
      return at < n - 1 && !gap.includes("\n")
        ? `${core}${tight ? "\n" : "\n\n"}`
        : `${core}${gap}`;
    })
    .join("");
  const from = siblings[0]?.from ?? 0;
  const end = siblings[n - 1]?.to ?? from;
  return { from, to: end, insert };
}

/** Where `index` goes among `kids` (page order), placed before one sibling or after another. */
export function positionAmong(
  kids: readonly number[],
  index: number,
  place: { before: number | null; after: number | null },
): number {
  const rest = kids.filter((k) => k !== index);
  if (place.before !== null) return rest.indexOf(place.before);
  return place.after === null ? -1 : rest.indexOf(place.after) + 1;
}

/**
 * Where section `index` of `was`, a tree a moment old, is in `now`: by its
 * heading path and which of that name it is; null when it's gone.
 */
export function sameIn(was: SectionTree, now: SectionTree, index: number): number | null {
  const key = keysOf(was)[index];
  const at = key === undefined ? -1 : keysOf(now).indexOf(key);
  return at < 0 ? null : at;
}
