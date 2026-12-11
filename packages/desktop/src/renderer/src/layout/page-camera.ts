/**
 * The camera on the page (layout/map-camera.ts): a box asked for is its section,
 * and showing it is scrolling its heading into view. As on the map, it moves
 * only when it has to.
 */

/**
 * Whether a heading is already in sight: its line within the page's view, clear of the top
 * edge and above the lower part where the voice bar sits. `top` is the line's top from the
 * view's top, in pixels.
 */
export function headingInSight(top: number, height: number, viewHeight: number): boolean {
  return top >= 0 && top + height <= viewHeight * 0.8;
}

/**
 * The section an edit is in, by its heading path, or the nearest one above it that the doc
 * has: an edit that adds a section is shown at the section it goes under.
 */
export function sectionAtPath<S extends { path: readonly string[] }>(
  sections: readonly S[],
  path: readonly string[],
): S | null {
  for (let n = path.length; n > 0; n--) {
    const want = path.slice(0, n).join("\u0000");
    const found = sections.find((s) => s.path.join("\u0000") === want);
    if (found) return found;
  }
  return null;
}
