/**
 * Where the map's camera goes to show some boxes, and how it gets there. Apart
 * from voice, which is its first caller: anything that has boxes to show (a
 * list, a search, an agent at work) asks the same way (`layout/map-camera.ts`).
 * The camera moves only when it has to: boxes already in sight and readable
 * are left where they are, as a map that moves at every sentence is tiring.
 */
export type View = { x: number; y: number; z: number };
export type Size = { w: number; h: number };
/** A box by its middle and size, in the map's own units. */
export type Rect = { x: number; y: number; w: number; h: number };

/** The nearest and furthest a focus zooms: a name still reads, and a box isn't the whole window. */
export const FOCUS_MIN = 0.75;
export const FOCUS_MAX = 1.35;
/** How much of the window the boxes may take, each way. */
const FILL = 0.5;
/** A map's zoom never leaves this range (map-zoom.ts). */
const ZOOM_MIN = 0.2;
const ZOOM_MAX = 2.5;
/** One "zoom in" or "zoom out". */
export const ZOOM_STEP = 1.3;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** The rectangle that holds them all. */
export function frameOf(rects: readonly Rect[]): Rect | null {
  if (!rects.length) return null;
  const l = Math.min(...rects.map((r) => r.x - r.w / 2));
  const r = Math.max(...rects.map((b) => b.x + b.w / 2));
  const t = Math.min(...rects.map((b) => b.y - b.h / 2));
  const b = Math.max(...rects.map((r2) => r2.y + r2.h / 2));
  return { x: (l + r) / 2, y: (t + b) / 2, w: r - l, h: b - t };
}

/** The view with this point of the map at the window's middle, at this zoom. */
const centred = (cx: number, cy: number, z: number, size: Size): View => ({
  x: size.w / 2 - cx * z,
  y: size.h / 2 - cy * z,
  z,
});
const middle = (v: View, size: Size) => ({
  x: (size.w / 2 - v.x) / v.z,
  y: (size.h / 2 - v.y) / v.z,
});

/**
 * The view that shows these boxes: in the middle, as far in as reads well and
 * still leaves room around them. Null when they are already in sight and
 * readable, unless `force` (the person asked to go there).
 */
export function focusView(
  rects: readonly Rect[],
  size: Size,
  view: View,
  force = false,
): View | null {
  const f = frameOf(rects);
  if (!f || size.w <= 0 || size.h <= 0) return null;
  if (!force) {
    const sx = f.x * view.z + view.x;
    const sy = f.y * view.z + view.y;
    const inSight =
      sx - (f.w * view.z) / 2 >= size.w * 0.08 &&
      sx + (f.w * view.z) / 2 <= size.w * 0.92 &&
      sy - (f.h * view.z) / 2 >= size.h * 0.1 &&
      sy + (f.h * view.z) / 2 <= size.h * 0.82;
    if (inSight && view.z >= FOCUS_MIN) return null;
  }
  const z = clamp(
    Math.min((size.w * FILL) / Math.max(f.w, 1), (size.h * FILL) / Math.max(f.h, 1)),
    FOCUS_MIN,
    FOCUS_MAX,
  );
  return centred(f.x, f.y, z, size);
}

/** One step in (k above 1) or out, about the window's middle. */
export function zoomedView(view: View, size: Size, k: number): View {
  const at = middle(view, size);
  return centred(at.x, at.y, clamp(view.z * k, ZOOM_MIN, ZOOM_MAX), size);
}

/**
 * The move from one view to another: how long it takes, and the view at each
 * part of it (0 to 1). A long way eases out a little in the middle, so the map
 * is seen going by, then in again.
 */
export function flight(from: View, to: View, size: Size): { ms: number; at: (p: number) => View } {
  const a = middle(from, size);
  const b = middle(to, size);
  const far = Math.hypot(b.x - a.x, b.y - a.y) * Math.min(from.z, to.z);
  const dip = clamp(far / 2200, 0, 0.32);
  return {
    ms: Math.round(clamp(320 + far * 0.35, 320, 900)),
    at: (p) => {
      const t = clamp(p, 0, 1);
      const e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      const z = (from.z + (to.z - from.z) * e) * (1 - dip * Math.sin(Math.PI * t));
      return centred(a.x + (b.x - a.x) * e, a.y + (b.y - a.y) * e, z, size);
    },
  };
}
