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

export type Drop = {
  before: number | null;
  after: number | null;
  /** The line showing where it lands, in map space. */
  line: { x: number; y: number; w: number };
};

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
    .sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2));
  const above = (top: number) => others.filter((b) => b.y + b.h / 2 <= top + me.h / 2);
  const was = above(me.y);
  const now = above(y);
  if (now.length === was.length && now.every((b, i) => b.id === was[i]?.id)) return null;
  const prev = now.at(-1) ?? null;
  const next = others[now.length] ?? null;
  const by = next ?? prev;
  if (!by) return null;
  if (x !== undefined && Math.abs(x - by.x) >= (me.w + by.w) / 2) return null;
  const lineY =
    prev && next ? (prev.y + prev.h + next.y) / 2 : next ? next.y - 10 : by.y + by.h + 10;
  return {
    before: next?.index ?? null,
    after: next ? null : (prev?.index ?? null),
    line: { x: by.x, y: lineY, w: by.w },
  };
}
