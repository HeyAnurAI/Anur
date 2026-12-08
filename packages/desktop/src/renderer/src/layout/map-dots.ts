import type { CSSProperties } from "react";

/**
 * The map's dots under a view panned to (x, y) at zoom z: they start where the
 * map does and grow with it, so they move as part of the map (styles/map.css reads
 * --map-zoom for their size and spacing).
 */
export function dotsAt(view: { x: number; y: number; z: number }): CSSProperties {
  return {
    "--map-zoom": String(view.z),
    backgroundPosition: `${String(view.x)}px ${String(view.y)}px`,
  } as CSSProperties;
}
