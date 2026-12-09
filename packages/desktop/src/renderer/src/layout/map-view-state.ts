import { useRef, useState } from "react";
import { NO_FILTER, filterFrom, filtering, type MapFilter } from "./map-filter.ts";

/**
 * How one person has a map arranged: which branches are folded, which chips are
 * open. It's kept per person on this Mac or browser, never in the doc, so a
 * teammate's folds never change your map. Something new on the map that opens
 * or shuts gets a name here and uses useMapViewSet.
 *
 * A box is kept by its ID and by its place (its heading path, as keysOf gives
 * it), as a bookmark is. A box's ID can change while its heading stays: another
 * Mac gave the heading a new ID, or the box was folded before its ID was read.
 * The ID alone lost the fold then, and the box showed open again.
 */
export type MapViewSet = "folded" | "unfolded";

const keyOf = (name: MapViewSet, docPath: string) => `anur.map-${name}:${docPath}`;

/** The IDs kept under `name` for this doc: empty when there's none or it can't be read. */
export function keptSet(
  name: MapViewSet,
  docPath: string,
  store: Storage = localStorage,
): ReadonlySet<string> {
  try {
    const list: unknown = JSON.parse(store.getItem(keyOf(name, docPath)) ?? "[]");
    return new Set(Array.isArray(list) ? list.filter((x) => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

export function keepSet(
  name: MapViewSet,
  docPath: string,
  ids: ReadonlySet<string>,
  store: Storage = localStorage,
): void {
  try {
    if (ids.size === 0) store.removeItem(keyOf(name, docPath));
    else store.setItem(keyOf(name, docPath), JSON.stringify([...ids]));
  } catch {
    // A remembered fold is a nicety.
  }
}

const placesKeyOf = (name: MapViewSet, docPath: string) => `anur.map-${name}-at:${docPath}`;

/** The place each kept ID was last seen at. Its own key, so the list of IDs reads as it always has. */
export function keptPlaces(
  name: MapViewSet,
  docPath: string,
  store: Storage = localStorage,
): Readonly<Record<string, string>> {
  try {
    const at: unknown = JSON.parse(store.getItem(placesKeyOf(name, docPath)) ?? "{}");
    if (!at || typeof at !== "object" || Array.isArray(at)) return {};
    return Object.fromEntries(
      Object.entries(at).filter((e): e is [string, string] => typeof e[1] === "string"),
    );
  } catch {
    return {};
  }
}

export function keepPlaces(
  name: MapViewSet,
  docPath: string,
  places: Readonly<Record<string, string>>,
  store: Storage = localStorage,
): void {
  try {
    if (Object.keys(places).length === 0) store.removeItem(placesKeyOf(name, docPath));
    else store.setItem(placesKeyOf(name, docPath), JSON.stringify(places));
  } catch {
    // As for the IDs.
  }
}

/** A box drawn before its ID was read is known by its place: `new:<place>`. */
const TEMP = "new:";

/**
 * The kept IDs against the boxes on the map now (`live`: each box's place and
 * ID). An ID on the map stays, and its place is noted again, so a rename is
 * followed. An ID that isn't on the map moves to the box now at its place.
 * One with neither stays as it is: its box may come back, as after an undo.
 */
export function followBoxes(
  ids: ReadonlySet<string>,
  places: Readonly<Record<string, string>>,
  live: ReadonlyMap<string, string>,
): { ids: ReadonlySet<string>; places: Record<string, string> } {
  const placeOf = new Map([...live].map(([place, id]) => [id, place]));
  const next = new Set<string>();
  const at: Record<string, string> = {};
  for (const id of ids) {
    const here = placeOf.get(id);
    const was = here ?? places[id] ?? (id.startsWith(TEMP) ? id.slice(TEMP.length) : undefined);
    const now = here === undefined && was !== undefined ? (live.get(was) ?? id) : id;
    next.add(now);
    if (was !== undefined) at[now] = was;
  }
  return { ids: next, places: at };
}

/**
 * Whether the section chosen now is the one chosen before, at a new index: the
 * same ID, or the same place while its ID isn't read yet. A heading added above
 * it moves its index, and that alone must not open the branch it's folded in.
 */
export function sameChoice(
  was: { id: string; key: string } | null,
  now: { id: string; key: string },
): boolean {
  return was !== null && (was.id === now.id || was.key === now.key);
}

/**
 * A set of IDs for this doc's map, kept as it changes. The map is keyed per doc, so docPath is fixed.
 * `follow` takes the boxes on the map each time their IDs are read, so each kept box is found again.
 */
export function useMapViewSet(
  name: MapViewSet,
  docPath: string,
): [
  ReadonlySet<string>,
  (next: ReadonlySet<string> | ((was: ReadonlySet<string>) => ReadonlySet<string>)) => void,
  (live: ReadonlyMap<string, string>) => void,
] {
  const [ids, setIds] = useState(() => keptSet(name, docPath));
  /** The boxes as their IDs were last read: where a box folded now is. */
  const boxes = useRef<ReadonlyMap<string, string>>(new Map());
  const keep = (was: ReadonlySet<string>, wanted: ReadonlySet<string>) => {
    const now = followBoxes(wanted, keptPlaces(name, docPath), boxes.current);
    keepPlaces(name, docPath, now.places);
    // The same set as before stays the same object, so nothing draws again for it.
    if (now.ids.size === was.size && [...now.ids].every((id) => was.has(id))) return was;
    keepSet(name, docPath, now.ids);
    return now.ids;
  };
  const set = (next: ReadonlySet<string> | ((was: ReadonlySet<string>) => ReadonlySet<string>)) => {
    setIds((was) => keep(was, typeof next === "function" ? next(was) : next));
  };
  const follow = (live: ReadonlyMap<string, string>) => {
    boxes.current = live;
    setIds((was) => keep(was, was));
  };
  return [ids, set, follow];
}

const closedKey = (docPath: string) => `anur.map-closed:${docPath}`;

/** Whether this doc's map hides its done and cancelled boxes (View), kept as the folds are. */
export function useMapClosedHidden(docPath: string): [boolean, (hide: boolean) => void] {
  const [hide, setHide] = useState(() => {
    try {
      return localStorage.getItem(closedKey(docPath)) === "hide";
    } catch {
      return false;
    }
  });
  const set = (next: boolean) => {
    setHide(next);
    try {
      if (next) localStorage.setItem(closedKey(docPath), "hide");
      else localStorage.removeItem(closedKey(docPath));
    } catch {
      // A remembered view is a nicety.
    }
  };
  return [hide, set];
}

const filterKey = (docPath: string) => `anur.map-filter:${docPath}`;

export function keptFilter(docPath: string, store: Storage = localStorage): MapFilter {
  try {
    return filterFrom(JSON.parse(store.getItem(filterKey(docPath)) ?? "null"));
  } catch {
    return NO_FILTER;
  }
}

/** The map's View filter for this doc (map-filter.ts), kept as it changes, as the folds are. */
export function useMapFilter(docPath: string): [MapFilter, (next: MapFilter) => void] {
  const [filter, setFilter] = useState(() => keptFilter(docPath));
  const set = (next: MapFilter) => {
    setFilter(next);
    try {
      if (filtering(next)) localStorage.setItem(filterKey(docPath), JSON.stringify(next));
      else localStorage.removeItem(filterKey(docPath));
    } catch {
      // A remembered view is a nicety.
    }
  };
  return [filter, set];
}
