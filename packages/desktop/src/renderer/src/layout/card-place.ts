/**
 * Where a box's hover card opens (Design - Smart Map, Gestures and placement):
 * where it covers nothing, trying the empty outer side first, then below, then
 * above, then toward the middle; then below and above hanging toward the middle;
 * then slid along the box's edge, or a little further off it, to the nearest clear place. If every place covers
 * something, the one that covers the fewest boxes. All in screen pixels, within the map.
 */
export type Rect = { left: number; top: number; right: number; bottom: number };

const overlaps = (a: Rect, b: Rect) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

export function cardPlace(o: {
  /** The box, on screen. */
  box: Rect;
  /** Which side of the map the box is on: -1 left, 1 right, 0 the title. */
  side: -1 | 0 | 1;
  /** Every other box on screen, that the card shouldn't cover. */
  others: readonly Rect[];
  /** The map's size on screen. */
  width: number;
  height: number;
  /** The card's size. */
  w: number;
  h: number;
  /** Room between the box and the card, and from the map's edge. */
  gap?: number;
  margin?: number;
  /** How far it may slide along the box's edge for a clear place. */
  slide?: number;
}): { x: number; y: number } {
  const gap = o.gap ?? 12;
  const m = o.margin ?? 8;
  const clampY = (y: number) => Math.max(m, Math.min(y, o.height - o.h - m));
  const clampX = (x: number) => Math.max(m, Math.min(x, o.width - o.w - m));
  const rightOf = { x: o.box.right + gap, y: clampY(o.box.top) };
  const leftOf = { x: o.box.left - gap - o.w, y: clampY(o.box.top) };
  // Below or above, it hangs toward the outer side, away from the middle's boxes.
  const alongX = clampX(
    o.side === -1
      ? o.box.right - o.w
      : o.side === 1
        ? o.box.left
        : (o.box.left + o.box.right) / 2 - o.w / 2,
  );
  const below = { x: alongX, y: o.box.bottom + gap };
  const above = { x: alongX, y: o.box.top - gap - o.h };
  const outer = o.side === -1 ? leftOf : rightOf;
  const inner = o.side === -1 ? rightOf : leftOf;
  // Below or above again, hanging toward the middle: over lines, clear of boxes.
  const inX = clampX(o.side === -1 ? o.box.left : o.box.right - o.w);
  const order =
    o.side === 0
      ? [below, above, rightOf, leftOf]
      : [outer, below, above, inner, { x: inX, y: below.y }, { x: inX, y: above.y }];
  const rect = (p: { x: number; y: number }): Rect => ({
    left: p.x,
    top: p.y,
    right: p.x + o.w,
    bottom: p.y + o.h,
  });
  const fits = (p: { x: number; y: number }) =>
    p.x >= m && p.y >= m && p.x + o.w <= o.width - m && p.y + o.h <= o.height - m;
  const covers = (p: { x: number; y: number }) =>
    o.others.filter((r) => overlaps(rect(p), r)).length;
  const inside = order.filter(fits);
  const clear = inside.find((p) => covers(p) === 0);
  if (clear) return clear;
  // None is clear: the nearest clear place along the box's edge. It stays level with the
  // box beside it, or over it above and below (within a row's height), so it never reads
  // as another box's card.
  const near = 16;
  const level = (p: { y: number }) => p.y < o.box.bottom + near && p.y + o.h > o.box.top - near;
  const over = (p: { x: number }) => p.x < o.box.right + near && p.x + o.w > o.box.left - near;
  const step = 8;
  for (let d = step; d <= (o.slide ?? 96); d += step)
    for (const s of [-d, d]) {
      const beside = [outer, inner].map((p) => ({ x: p.x, y: p.y + s })).filter(level);
      const along = [below, above].map((p) => ({ x: p.x + s, y: p.y })).filter(over);
      // Or a little further off, straight below or above, past what hems the box in.
      const off =
        d <= 48 ? [s < 0 ? { x: above.x, y: above.y - d } : { x: below.x, y: below.y + d }] : [];
      const slid = [...beside, ...along, ...off].find((p) => fits(p) && covers(p) === 0);
      if (slid) return slid;
    }
  const least = [...inside].sort((a, b) => covers(a) - covers(b))[0];
  return least ?? { x: clampX(inner.x), y: clampY(inner.y) };
}
