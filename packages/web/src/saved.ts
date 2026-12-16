/** The one map, kept in this browser's IndexedDB. */
import type { SessionOption } from "../../desktop/src/shared/ipc-contract.ts";
import type {
  PersonIcon,
  Purpose,
  RunOutcome,
  SectionColor,
  SectionPriority,
  SectionStatus,
} from "@anur/core";
import type { Mode } from "@anur/helper/protocol";
import type { InkStroke, ThreadItem } from "./shared.ts";
import type { Kept } from "./box-ids.ts";
import type { KeptInput } from "./carried.ts";

/** A doc in a folder on the Mac, by the folder's real path and the doc's path in it. */
export type DocRef = { space: string; path: string };

/** Where a doc's map (its chats, positions, marks) is kept while another map is open. */
export const docKey = (d: DocRef) => `doc:${d.space}\n${d.path}`;

export type Option = { id: string; title: string; text: string; why?: string };

/** One thing in a thread, as the desktop's side chat shows it (32.3): the same shapes, kept here. */
export type Item = ThreadItem;
export type Options = Extract<Item, { kind: "options" }>;

/** How a run ended, as its agent reported it (anur_report_run), for its turn. */
export type Outcome = RunOutcome & { turn: string };

/** One direction on one box: its own chat and its own session. */
export type Thread = {
  id: string;
  box: string;
  title: string;
  /** The option it explores, and the thread that offered it. */
  explores: { thread: string; option: string } | null;
  /** A /plan thread (smart map 31.7): its options are tasks, kept with ◌. */
  plans?: boolean;
  /** An Execute or a Fact-check on its box (31.6). */
  purpose?: Purpose | null;
  /** Asked from the map, as /deeper (31.5): named as asked, and never renamed. */
  asked?: boolean;
  /** Closed: kept, out of the box's list. */
  closed?: boolean;
  startedAt?: string;
  lastAt: string;
  items: Item[];
  /** What each turn sent the agent, by turn, when Anur wrote more than shows. */
  sent?: Record<string, string>;
  /** The mode, model and effort picked for it under the Ask box (32.5); no effort is its own. */
  picks?: { mode: Mode; model: string | null; effort?: string | null };
  /** How its last run ended, as reported; and how its last turn ended. */
  outcome?: Outcome | null;
  ended?: { turn: string; how: "done" | "stopped" | "error" } | null;
  session: string | null;
  /** The agent it runs on, as Anur Connect names it (34.5); Connect's default when left out. */
  agent?: string;
  /** The agent each turn ran on, by turn, so a chat moved to another agent shows who said what. */
  turnAgents?: Record<string, string>;
  /** The agent's own choices picked for it, by ID, as the Mac app keeps them (34.5). */
  chosen?: { id: string; value: string }[];
  /** Its session's own choices as they last stood, as Anur Connect reported them (34.5). */
  sessionOptions?: SessionOption[];
  /** The map as this thread's agent last saw it. */
  seen: string | null;
  /** What its agent brought in (4.3), and the files it wrote, which never count as inputs. */
  inputs?: KeptInput[];
  made?: string[];
  /** The carried inputs as its agent was last sent them. */
  inputsSent?: string | null;
};

export type Saved = {
  version: 3;
  text: string;
  boxes: Kept[];
  positions: Record<string, { x: number; y: number }>;
  ink: InkStroke[];
  threads: Thread[];
  open?: string | null;
  /**
   * A doc in a folder on the Mac, opened through Anur Connect (Design - Web Spaces): its
   * text is the file's, saved back there. `saved` is the text as last read from or written
   * to the file, what the page's autosave merges from (editor/autosave.ts); null before the
   * first read. None for a map kept in this browser.
   */
  doc?: DocRef & { saved: string | null };
  /** Each heading's status and owner, by box ID, from before they were kept in the headings. */
  marks?: Record<
    string,
    {
      status?: SectionStatus;
      owner?: string;
      priority?: SectionPriority;
      due?: string;
      color?: SectionColor;
    }
  >;
  /** People added as owners, with their icons. */
  people?: { name: string; icon: PersonIcon }[];
  /** Pictures dropped or pasted on its boxes (36.4), as data URLs by the name the text embeds. */
  pictures?: Record<string, string>;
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
  const get = (key: string) =>
    new Promise<unknown>((resolve, reject) => {
      const read = db.transaction("map").objectStore("map").get(key);
      read.onsuccess = () => {
        resolve(read.result ?? null);
      };
      read.onerror = () => {
        reject(read.error ?? new Error("The saved map couldn't be read."));
      };
    });
  const saved = await get("one");
  /** Earlier maps (map-history.ts); none when they can't be read. */
  const history = await get("history").catch(() => null);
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
  /** A write that says when it has landed, before the page goes on (map history's swaps). */
  const putNow = (key: string, value: unknown) =>
    new Promise<void>((resolve, reject) => {
      const change = db.transaction("map", "readwrite");
      const store = change.objectStore("map");
      if (value) store.put(value, key);
      else store.delete(key);
      change.oncomplete = () => {
        resolve();
      };
      change.onerror = () => {
        reject(change.error ?? new Error("This browser won't keep the map."));
      };
    });
  return {
    saved,
    history,
    /** Earlier maps, kept beside the one map. */
    writeHistory: (list: unknown) => putNow("history", list),
    /** The current map, written now, for a swap that reloads the page after. */
    writeNow: (map: Saved | null) => putNow("one", map),
    /** A doc's map, kept under its own key while another is open (Design - Web Spaces). */
    readDoc: (d: DocRef) => get(docKey(d)).catch(() => null) as Promise<Saved | null>,
    writeDoc: (map: Saved & { doc: DocRef }) => putNow(docKey(map.doc), map),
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
