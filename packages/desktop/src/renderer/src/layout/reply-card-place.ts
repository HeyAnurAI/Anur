/**
 * Where a chat row's reply card opens: beside its row, left of the panel, over the
 * edge of the map or page, so the rows a person is reading down stay in view. Level
 * with its row, kept inside the window. In window pixels, for a card fixed in place.
 */
export const REPLY_CARD_W = 248;
const GAP = 8;
const EDGE = 8;

export function replyCardPlace(o: {
  /** The row hovered. */
  row: { top: number };
  /** The panel the row is in. */
  panel: { left: number };
  /** The window. */
  window: { width: number; height: number };
  /** The card's height; a guess does until it's drawn. */
  height: number;
}): { top: number; right: number } {
  const top = Math.max(EDGE, Math.min(o.row.top, o.window.height - o.height - EDGE));
  // Its right edge stops short of the panel; in a window too narrow for that it keeps to the window's left edge.
  const right = Math.min(o.window.width - o.panel.left + GAP, o.window.width - REPLY_CARD_W - EDGE);
  return { top, right: Math.max(EDGE, right) };
}
