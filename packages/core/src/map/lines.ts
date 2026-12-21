/**
 * Where the map's lines run, so a proposed edit's underline, the line on to the
 * next box and a branch's fold circle all sit on one line. Anur's map and the
 * map other apps draw (packages/map) take their lines from here.
 */

/** How far out from its box a branch's fold circle sits: the first thing on its line. */
export const FOLD_AT = 14;
/** How far out the lines to its children part: past the circle, where the box's + sits. */
export const FOLD_OUT = 34;
/** The least room a line needs past the circle to bend to its box. */
const BEND_ROOM = 16;

/** A shape a line can meet: its middle, its size, and whether it's text on a line (an edit). */
export type Shape = {
  x: number;
  y: number;
  w: number;
  h: number;
  textual?: boolean;
  /** A box with a picture under its name (36.4): its lines meet the name. */
  visual?: unknown;
};

/** How thick the lines between boxes are, in the map's CSS. */
export const LINE_W = 1.1;

/**
 * Where a line meets a box: its middle, or the middle of a proposed edit's
 * underline. The underline is the box's bottom border, drawn inside its
 * height, so its middle is half a line above the box's bottom edge. A box
 * with a picture under its name is met at its name, `pictureRoom` above.
 */
export const lineAt = (s: Shape, pictureRoom = 0) =>
  s.textual ? s.y + s.h / 2 - LINE_W / 2 : s.visual ? s.y - pictureRoom / 2 : s.y;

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
 * A sideways line from `parent` to `child`. From a box with a fold circle
 * (`fan`), it runs level out past the circle and the + beside it and bends
 * from there, so both sit on one line however far up or down its children
 * go. With no room past them, it bends from the box as others do.
 */
export function sideways(
  parent: Shape,
  child: Shape,
  fan: boolean,
  lineY: (s: Shape) => number = lineAt,
): string {
  const side = child.x >= parent.x ? 1 : -1;
  const x1 = parent.x + (side * parent.w) / 2;
  const x2 = child.x - (side * child.w) / 2;
  const y1 = lineY(parent);
  const y2 = lineY(child);
  const from = fan && side * (x2 - x1) >= FOLD_OUT + BEND_ROOM ? x1 + side * FOLD_OUT : x1;
  const mid = (from + x2) / 2;
  const out = from === x1 ? "" : ` L ${String(from)} ${String(y1)}`;
  return `M ${String(x1)} ${String(y1)}${out} C ${String(mid)} ${String(y1)}, ${String(mid)} ${String(y2)}, ${String(x2)} ${String(y2)}`;
}
