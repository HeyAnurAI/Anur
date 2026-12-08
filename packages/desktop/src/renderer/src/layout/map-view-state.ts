import { useState } from "react";
import { NO_FILTER, filterFrom, filtering, type MapFilter } from "./map-filter.ts";

/**
 * How one person has a map arranged: which branches are folded, which chips are
 * open. It's kept per person on this Mac or browser, never in the doc, so a
 * teammate's folds never change your map. Something new on the map that opens
 * or shuts gets a name here and uses useMapViewSet.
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

/** A set of IDs for this doc's map, kept as it changes. The map is keyed per doc, so docPath is fixed. */
export function useMapViewSet(
  name: MapViewSet,
  docPath: string,
): [
  ReadonlySet<string>,
  (next: ReadonlySet<string> | ((was: ReadonlySet<string>) => ReadonlySet<string>)) => void,
] {
  const [ids, setIds] = useState(() => keptSet(name, docPath));
  const set = (next: ReadonlySet<string> | ((was: ReadonlySet<string>) => ReadonlySet<string>)) => {
    setIds((was) => {
      const now = typeof next === "function" ? next(was) : next;
      keepSet(name, docPath, now);
      return now;
    });
  };
  return [ids, set];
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
