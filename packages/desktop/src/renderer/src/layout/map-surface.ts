/**
 * What floats over the map: one thing at a time (decided 2026-12-06). A box's
 * note field, its `/` commands, a mark's picker, its links, a task's Execute ·
 * Done, and the hover card each opened on their own and claimed the same spot
 * beside a box, so one covered another (the card over Execute · Done, a picker
 * over a fold). Now each asks here whether it's the one that shows.
 *
 * What the person asked for outranks what came by itself: a picker or a task's
 * bar beats the card that opens on hover. A card they asked for (⌘I, or one
 * they're typing in) beats the rest. One hidden comes back when the one above it
 * closes. A new floating thing on the map takes its place in SURFACE_ORDER.
 */

export type Surface = "note" | "commands" | "marks" | "links" | "tools" | "card";

/** Highest first: the first one open is the one that shows. */
export const SURFACE_ORDER: readonly Surface[] = [
  "note",
  "commands",
  "marks",
  "links",
  "tools",
  "card",
];

/**
 * The one surface the map shows, of those open; null when none is. A card the
 * person asked for comes first, ahead of the rest.
 */
export function surfaceShown(
  open: Partial<Record<Surface, boolean>>,
  cardAsked = false,
): Surface | null {
  if (cardAsked && open.card) return "card";
  return SURFACE_ORDER.find((s) => open[s]) ?? null;
}
