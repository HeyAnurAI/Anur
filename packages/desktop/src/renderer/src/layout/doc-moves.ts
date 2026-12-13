import { loadPlace, savePlace } from "./doc-place.ts";
import type { Move } from "./file-history.ts";
import { mapPlaces, placesRenamed } from "./map-place.ts";
import { mapRenamed } from "./map-view-state.ts";

/** Something the window keeps under a doc's path, moved to its new path. */
export type FollowsMove = (move: Move, folder: string, storage: Storage) => void;

/**
 * Everything this window keeps by a doc's path, outside the app's own state:
 * Page or Map as it was left, the map's folds, filter and focus, and where the
 * map was. A doc moved in Anur or on disk, as by an agent's mv, keeps them all
 * (`followMoved` in App.tsx runs both). Something new kept by path goes here.
 */
export const FOLLOWS_MOVE: readonly FollowsMove[] = [
  (m, folder, storage) => {
    const place = loadPlace(storage, folder, m.from);
    if (place) savePlace(storage, folder, m.to, place);
  },
  (m, _folder, storage) => {
    mapRenamed(m.from, m.to, storage);
  },
  (m) => {
    placesRenamed(mapPlaces, m.from, m.to);
  },
];

/** Each moved doc's kept things, under its new path. */
export function followDocMoves(
  docs: readonly Move[],
  folder: string,
  storage: Storage = localStorage,
): void {
  for (const m of docs) for (const follow of FOLLOWS_MOVE) follow(m, folder, storage);
}
