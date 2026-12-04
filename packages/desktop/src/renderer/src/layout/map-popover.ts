/**
 * Where a pop-up on the map opens: Keep · Drop, Done, the `/` list (Design - Smart
 * Map, Gestures and placement). One rule for all of them:
 *
 *   nothing drawn past the thing  →  beside it, on that empty side
 *   else                          →  above it
 *   near the window's edge        →  flipped, so none of it is cut off
 *   no room on that side          →  a bar stays on its row, and MapPopover
 *                                    slides it in just enough to fit, so it
 *                                    never covers the things above and below;
 *                                    the taller `/` list goes above or below
 */
export type PopPlace = {
  at: "beside" | "above" | "below";
  /** On the map's left side: beside goes left, above and below line up with its right end. */
  left: boolean;
  /** Beside, near the window's foot: lined up with its bottom instead of its middle. */
  low: boolean;
};

export function popPlace(o: {
  /** Which side of the map it's on: -1 left, 1 right, 0 the title. */
  side: -1 | 0 | 1;
  /** Nothing is drawn past it on its outer side. */
  nothingPast: boolean;
  /** Its top and bottom on screen, and the window's height, in pixels. */
  top: number;
  bottom: number;
  height: number;
  /** How much room the pop-up needs. */
  need: number;
  /** Its outer edge on screen (its right end on the right side, its left end on the left), the map's width, and how wide the pop-up is. */
  outer?: number;
  width?: number;
  wide?: number;
}): PopPlace {
  const left = o.side === -1;
  // How far past the map's edge it would run, beside the thing.
  const over =
    o.outer === undefined || o.width === undefined
      ? 0
      : Math.max(0, left ? (o.wide ?? 0) - o.outer : o.outer + (o.wide ?? 0) - o.width);
  const low = o.bottom > o.height - o.need / 2;
  // A bar stays on its row, slid in once drawn (slideIn): above or below, it would cover
  // the next thing in a column. The tall `/` list goes beside only where it fits.
  if (o.side !== 0 && o.nothingPast && (over === 0 || o.need <= 100))
    return { at: "beside", left, low };
  return { at: o.top < o.need ? "below" : "above", left, low: false };
}

/**
 * How far a pop-up drawn beside a thing must slide, in screen pixels, to stay
 * inside the map (`margin` clear of its edge): negative moves it left. Measured
 * once it's drawn, so no width is guessed.
 */
export function slideIn(
  pop: { left: number; right: number },
  map: { left: number; right: number },
  margin = 8,
): number {
  if (pop.right > map.right - margin) return map.right - margin - pop.right;
  if (pop.left < map.left + margin) return map.left + margin - pop.left;
  return 0;
}

/** Its classes, for MapPopover. */
export const popClass = (p: PopPlace): string =>
  `map-pop ${p.at}${p.left ? " left" : ""}${p.low ? " low" : ""}`;
