import type { PersonIcon, SectionStatus } from "@anur/core";
/** The one map, kept in this browser's IndexedDB. */
import type { InkStroke } from "./shared.ts";
import type { Kept } from "./box-ids.ts";

export type Option = { id: string; title: string; text: string; why?: string };

export type Options = {
  kind: "options";
  id: string;
  /** The box they're for, where they hang on the map. */
  box: string;
  /** What they choose between; asked again, the new set takes the old one's place on the map. */
  choice: string;
  /** The explored option these narrow. */
  within: string | null;
  options: Option[];
  added: string[];
  explored: string[];
  skipped: string[];
};

export type Item =
  /** `prompt` is what the agent was sent, when that's more than what shows. */
  | { kind: "person"; text: string; prompt?: string }
  | { kind: "agent"; text: string }
  | { kind: "changed"; id: string; boxes: string[]; undone: boolean }
  | Options
  | { kind: "note"; text: string; error: boolean };

/** One direction on one box: its own chat and its own session. */
export type Thread = {
  id: string;
  box: string;
  title: string;
  /** The option it explores, and the thread that offered it. */
  explores: { thread: string; option: string } | null;
  /** A /plan thread (smart map 31.7): its options are tasks, kept with Pending status. */
  plans?: boolean;
  lastAt: string;
  items: Item[];
  session: string | null;
  /** The map as this thread's agent last saw it. */
  seen: string | null;
};

export type Saved = {
  version: 2;
  text: string;
  boxes: Kept[];
  positions: Record<string, { x: number; y: number }>;
  ink: InkStroke[];
  threads: Thread[];
  open: string | null;
  /** Each heading's status and owner, by box ID (map marks). */
  marks?: Record<string, { status?: SectionStatus; owner?: string }>;
  /** People added as owners, with their icons. */
  people?: { name: string; icon: PersonIcon }[];
};

const open = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("anur-map", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("map");
    };
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error("This browser won't keep the map."));
    };
  });

export async function openSaved() {
  const db = await open();
  const saved = await new Promise<unknown>((resolve, reject) => {
    const read = db.transaction("map").objectStore("map").get("one");
    read.onsuccess = () => {
      resolve(read.result ?? null);
    };
    read.onerror = () => {
      reject(read.error ?? new Error("The saved map couldn't be read."));
    };
  });
  const put = (key: string, value: unknown, failed: () => void) => {
    try {
      const change = db.transaction("map", "readwrite");
      const store = change.objectStore("map");
      if (value) store.put(value, key);
      else store.delete(key);
      change.onerror = failed;
      change.onabort = failed;
    } catch {
      failed();
    }
  };
  return {
    saved,
    /** Starts at once, so it lands even as the tab closes. */
    write: (map: Saved | null, failed: () => void) => {
      put("one", map, failed);
    },
    /** A map saved by an older page, set aside before it's upgraded. */
    setAside: (map: unknown) => {
      put("before-threads", map, () => undefined);
    },
  };
}
