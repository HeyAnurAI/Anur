/**
 * The web map's earlier maps, as the page uses them (map-history.ts has the
 * rules): New map keeps the map it replaces; opening one swaps it with the map
 * open now and reloads, so the page starts from it as from any saved map;
 * deleting one can be undone for a moment.
 */
import { entryOf, keep, type MapEntry } from "./map-history.ts";
import type { DocRef, Saved } from "./saved.ts";

export type History = ReturnType<typeof createHistory>;

export function createHistory(
  start: MapEntry[],
  io: {
    /** The map open now, saved this moment; null when there is none. */
    current: () => Saved | null;
    writeHistory: (list: MapEntry[]) => Promise<void>;
    /** A doc's map, kept under its own key, never in the list (Design - Web Spaces). */
    readDoc: (d: DocRef) => Promise<Saved | null>;
    writeDoc: (map: Saved & { doc: DocRef }) => Promise<void>;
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
  /**
   * The map open now, as the list would keep it. A doc's map goes under its own key
   * instead, to come back when the doc opens again, so it's never listed.
   */
  const nowEntry = async () => {
    const map = io.current();
    if (map?.doc) {
      await io.writeDoc({ ...map, doc: map.doc }).catch(() => undefined);
      return null;
    }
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
      await changed(keep(list, await nowEntry()));
    },
    /** Open an earlier map: it becomes the map, the one open now goes into the list, and the page starts again from it. */
    async open(id: string) {
      const chosen = list.find((e) => e.id === id);
      if (!chosen) return;
      const rest = list.filter((e) => e.id !== id);
      await changed(keep(rest, await nowEntry()));
      io.release();
      await io.writeNow(chosen.map);
      location.reload();
    },
    /**
     * Open a doc in a folder on the Mac (Design - Web Spaces): it becomes the map, with the
     * chats, positions and marks it had here before; the page starts again from it, and
     * reads its text from the file once Anur Connect answers.
     */
    async openDoc(d: DocRef) {
      const now = io.current();
      if (now?.doc && now.doc.space === d.space && now.doc.path === d.path) return;
      await changed(keep(list, await nowEntry()));
      const kept = await io.readDoc(d).catch(() => null);
      const map: Saved = kept?.doc
        ? kept
        : {
            version: 3,
            text: "",
            boxes: [],
            positions: {},
            ink: [],
            threads: [],
            doc: { ...d, hash: null, dirty: false },
          };
      io.release();
      await io.writeNow(map);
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
