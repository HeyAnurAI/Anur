/**
 * Where the map's lines run, so a heading's underline, the line on to the
 * next box and a branch's fold circle all sit on one line.
 */

/** A shape a line can meet: its middle, its size, and whether it's a text heading. */
export type Shape = { x: number; y: number; w: number; h: number; textual?: boolean };

/** How thick a text heading's underline and the lines between boxes are, in app.css. */
export const LINE_W = 1.1;

/**
 * Where a line meets a box: its middle, or the middle of a text heading's
 * underline. The underline is the box's bottom border, drawn inside its
 * height, so its middle is half a line above the box's bottom edge.
 */
export const lineY = (s: Shape) => (s.textual ? s.y + s.h / 2 - LINE_W / 2 : s.y);

/**
 * How high a sideways line is at x: the curve from (x1, y1) to (x2, y2) that
 * leaves and arrives level, its bend halfway between them.
 */
export function curveY(x1: number, y1: number, x2: number, y2: number, x: number): number {
  if (x2 === x1) return y1;
  const across = Math.min(1, Math.max(0, (x - x1) / (x2 - x1)));
  // How far across the curve is at t; it only ever grows, so halving finds t.
  const at = (t: number) => 1.5 * t - 1.5 * t * t + t * t * t;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const t = (lo + hi) / 2;
    if (at(t) < across) lo = t;
    else hi = t;
  }
  const t = (lo + hi) / 2;
  return y1 + (y2 - y1) * (3 * t * t - 2 * t * t * t);
}

/**
 * Where a branch's fold circle sits, x being how far out it is: on the line
 * to its one child, or in the middle of the lines to several. Folded, or with
 * no child beside it, it sits where the lines would leave.
 */
export function foldY(parent: Shape, side: 1 | -1, kids: readonly Shape[], x: number): number {
  const y1 = lineY(parent);
  const x1 = parent.x + (side * parent.w) / 2;
  const beside = kids.filter((k) => side * (k.x - parent.x) > (k.w + parent.w) / 2);
  if (beside.length === 0) return y1;
  const ys = beside.map((k) => curveY(x1, y1, k.x - (side * k.w) / 2, lineY(k), x));
  return ys.reduce((a, b) => a + b, 0) / ys.length;
}
