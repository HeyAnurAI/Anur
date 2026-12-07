/**
 * The web map's earlier maps, as the page uses them (map-history.ts has the
 * rules): New map keeps the map it replaces; opening one swaps it with the map
 * open now and reloads, so the page starts from it as from any saved map;
 * deleting one can be undone for a moment.
 */
import { entryOf, keep, type MapEntry } from "./map-history.ts";
import type { Saved } from "./saved.ts";

export type History = ReturnType<typeof createHistory>;

export function createHistory(
  start: MapEntry[],
  io: {
    /** The map open now, saved this moment; null when there is none. */
    current: () => Saved | null;
    writeHistory: (list: MapEntry[]) => Promise<void>;
    /** Stop the page saving the map open now: the reload would write it back over the one opened. */
    release: () => void;
    writeNow: (map: Saved | null) => Promise<void>;
  },
) {
  let list = start;
  const listeners = new Set<() => void>();
  const changed = (next: MapEntry[]) => {
    list = next;
    for (const l of listeners) l();
    return io.writeHistory(list).catch(() => undefined);
  };
  /** The map open now, as the list would keep it. */
  const nowEntry = () => {
    const map = io.current();
    return map?.text.trim() ? entryOf(map, new Date().toISOString()) : null;
  };
  return {
    list: () => list,
    subscribe: (on: () => void) => {
      listeners.add(on);
      return () => {
        listeners.delete(on);
      };
    },
    /** New map: the map open now goes into the list before it's cleared. */
    async keepCurrent() {
      await changed(keep(list, nowEntry()));
    },
    /** Open an earlier map: it becomes the map, the one open now goes into the list, and the page starts again from it. */
    async open(id: string) {
      const chosen = list.find((e) => e.id === id);
      if (!chosen) return;
      const rest = list.filter((e) => e.id !== id);
      await changed(keep(rest, nowEntry()));
      io.release();
      await io.writeNow(chosen.map);
      location.reload();
    },
    /** Delete one; it comes back with restore, as Undo does. */
    remove(id: string): MapEntry | null {
      const gone = list.find((e) => e.id === id) ?? null;
      if (gone) void changed(list.filter((e) => e.id !== id));
      return gone;
    },
    restore(entry: MapEntry) {
      void changed(keep(list, entry));
    },
  };
}
