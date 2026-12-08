/** The bars that lie on the map without being boxes: its keys and its legend. */
const ON_CANVAS = ".map-keys, .map-legend";

/**
 * Whether a right-click at `target` is on the map's canvas, for its menu: the
 * map itself, or a bar on it (the keys, the legend), as on a whiteboard.
 */
export const onCanvas = (target: EventTarget | null, map: EventTarget): boolean =>
  target === map ||
  (typeof (target as Element | null)?.closest === "function" &&
    (target as Element).closest(ON_CANVAS) !== null);
