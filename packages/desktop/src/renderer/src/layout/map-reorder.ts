/**
 * A section dragged past a sibling on its side of the map moves there in the
 * page too: before the sibling now under it, or after the last one.
 */
type B = {
  id: string;
  kind: string;
  index: number;
  parent: string | null;
  side: number;
  x: number;
  y: number;
  w: number;
  h: number;
};

export type Drop = { before: number | null; after: number | null };

/**
 * Where section `id`, moved to `y` (and `x`), lands among its siblings; null
 * when it crossed none, or was dropped away from their column: that's a free
 * move, and the box stays where it was put.
 */
export function dropSlot(boxes: readonly B[], id: string, y: number, x?: number): Drop | null {
  const me = boxes.find((b) => b.id === id);
  if (!me || me.kind !== "section" || me.parent === null) return null;
  const others = boxes
    .filter(
      (b) => b.kind === "section" && b.id !== id && b.parent === me.parent && b.side === me.side,
    )
    .sort((a, b) => a.y - b.y);
  // Boxes are placed by their centres.
  const above = (y: number) => others.filter((b) => b.y <= y);
  const was = above(me.y);
  const now = above(y);
  if (now.length === was.length && now.every((b, i) => b.id === was[i]?.id)) return null;
  const prev = now.at(-1) ?? null;
  const next = others[now.length] ?? null;
  const by = next ?? prev;
  if (!by) return null;
  if (x !== undefined && Math.abs(x - by.x) >= (me.w + by.w) / 2) return null;
  return {
    before: next?.index ?? null,
    after: next ? null : (prev?.index ?? null),
  };
}
