/**
 * Where a pop-up on the map opens: Keep · Drop, Done, the `/` list (Design - Smart
 * Map, Gestures and placement). One rule for all of them:
 *
 *   nothing drawn past the thing  →  beside it, on that empty side
 *   else                          →  above it
 *   near the window's edge        →  flipped, so none of it is cut off
 *   no room on that side          →  above it, so the panel beside the map
 *                                    never covers half of it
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
  const room =
    o.outer === undefined || o.width === undefined
      ? true
      : left
        ? o.outer - (o.wide ?? 0) >= 0
        : o.outer + (o.wide ?? 0) <= o.width;
  if (o.side !== 0 && o.nothingPast && room)
    return { at: "beside", left, low: o.bottom > o.height - o.need / 2 };
  return { at: o.top < o.need ? "below" : "above", left, low: false };
}

/** Its classes, for MapPopover. */
export const popClass = (p: PopPlace): string =>
  `map-pop ${p.at}${p.left ? " left" : ""}${p.low ? " low" : ""}`;
