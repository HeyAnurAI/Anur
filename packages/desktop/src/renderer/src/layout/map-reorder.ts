/**
 * A section dragged between its siblings in their column moves there in the
 * page too. The title's sections read clockwise, the left side bottom up, so
 * there "above" is later on the page; dropped among those on the other side,
 * one changes sides.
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

/** Where it goes on the page, and the side it moves to, if it changes sides. */
export type Drop = { before: number | null; after: number | null; side?: -1 | 1 };

/**
 * Where section `id`, its centre moved to `y` and `x`, lands among its
 * siblings; null when it crossed none, or was dropped away from their column:
 * that's a free move, and the box stays where it was put. Boxes are placed by
 * their centres.
 */
export function dropSlot(boxes: readonly B[], id: string, y: number, x?: number): Drop | null {
  const me = boxes.find((b) => b.id === id);
  if (!me || me.kind !== "section" || me.parent === null) return null;
  const parent = boxes.find((b) => b.id === me.parent);
  const titleLevel = parent?.side === 0;
  // The title's sections may cross to the other side; deeper ones stay on theirs.
  const side: -1 | 1 =
    parent?.side === 0 && x !== undefined ? (x < parent.x ? -1 : 1) : me.side === -1 ? -1 : 1;
  const kin = boxes.filter((b) => b.kind === "section" && b.id !== id && b.parent === me.parent);
  const others = kin.filter((b) => b.side === side).sort((a, b) => a.y - b.y);
  const above = (at: number) => others.filter((b) => b.y <= at);
  const crossed = side !== me.side;
  if (!crossed) {
    const was = above(me.y);
    const now = above(y);
    if (now.length === was.length && now.every((b, i) => b.id === was[i]?.id)) return null;
  }
  const prev = above(y).at(-1) ?? null;
  const next = others[above(y).length] ?? null;
  const by = next ?? prev;
  if (!by) {
    // The other side has none yet: the right is the page's start, the left its end.
    if (!crossed || kin.length === 0) return null;
    const byIndex = [...kin].sort((a, b) => a.index - b.index);
    return side === 1
      ? { before: byIndex[0]?.index ?? null, after: null, side }
      : { before: null, after: byIndex.at(-1)?.index ?? null, side };
  }
  if (x !== undefined && Math.abs(x - by.x) >= (me.w + by.w) / 2) return null;
  const reversed = titleLevel && side === -1;
  const place = reversed
    ? { before: prev?.index ?? null, after: prev ? null : (next?.index ?? null) }
    : { before: next?.index ?? null, after: next ? null : (prev?.index ?? null) };
  return crossed ? { ...place, side } : place;
}
