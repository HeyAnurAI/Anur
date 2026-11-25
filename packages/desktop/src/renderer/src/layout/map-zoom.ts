/** A map's zoom never leaves this range. */
const ZOOM_MIN = 0.2;
const ZOOM_MAX = 2.5;

/** One notch of a mouse wheel with ⌘ held: ten points of zoom, as on EdrawMind. */
const ZOOM_STEP = 0.1;

/** The least a mouse wheel reports for one notch on a Mac; less than this is a trackpad sliding. */
const NOTCH = 4;

/**
 * A map's zoom after one wheel event, on the doc map and the system map.
 *
 * A pinch (the browser reports it as a wheel with Control) follows the fingers.
 * ⌘ with a wheel goes one step of ten points a notch, whatever the speed: a Mac
 * multiplies the distance of a fast spin many times over, and following that
 * distance threw the map from one end of its range to the other in a flick.
 * A trackpad sliding with ⌘ held reports less than a notch at a time, and gets
 * that share of a step.
 */
export function zoomAfter(z: number, deltaY: number, pinch: boolean): number {
  const next = pinch
    ? z * Math.exp(-deltaY * 0.01)
    : Math.round((z - Math.max(-1, Math.min(1, deltaY / NOTCH)) * ZOOM_STEP) * 1000) / 1000;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next));
}
