/**
 * Where a map was left (30.40): back on its tab, or from the Page, it's as it
 * was. It's kept by where the title sat on screen, not by the pan: a map laid
 * out again can put the title elsewhere in its own coordinates.
 */
export type MapPlace = {
  z: number;
  /** The title's middle, from the map's top left, in screen pixels. */
  title: { x: number; y: number };
  userMoved: boolean;
  /** The selected section's key: another picked meanwhile is still brought into view. */
  selected: string;
  sides: ReadonlyMap<string, -1 | 1>;
};

type View = { x: number; y: number; z: number };
type Point = { x: number; y: number };

/** Where the title is on screen in this view. */
export const titleAt = (view: View, title: Point): Point => ({
  x: title.x * view.z + view.x,
  y: title.y * view.z + view.y,
});

/** The view that puts the title back where it was, at the zoom it was. */
export const viewAgain = (place: Pick<MapPlace, "z" | "title">, title: Point): View => ({
  x: place.title.x - title.x * place.z,
  y: place.title.y - title.y * place.z,
  z: place.z,
});

/** Each map as it was left, by tab and doc (`tab|doc`) and by the doc alone as its latest. Kept while Anur runs. */
export const mapPlaces = new Map<string, MapPlace>();

/** A doc's file renamed: what was left under `|from`, or `from` alone, is found under its new name. */
export function placesRenamed(places: Map<string, unknown>, from: string, to: string): void {
  for (const [key, left] of [...places])
    if (key === from || key.endsWith(`|${from}`))
      places.set(`${key.slice(0, key.length - from.length)}${to}`, left);
}
