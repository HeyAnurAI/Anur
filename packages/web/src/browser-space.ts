/**
 * A space kept in this browser, for the web without Anur Connect (Harshit, 2026-12-16):
 * docs to make and map, kept in IndexedDB, so the map works before any agent does.
 * Only the map and the page: chats, decisions, history and plugins need Connect, and
 * answer here as the Mac app does with nothing kept. A box keeps its ID through edits
 * as the web map always did (box-ids.ts).
 */
import { buildSectionTree, normalizeDocPath } from "@anur/core";
import type { FolderState } from "../../desktop/src/shared/ipc-contract.ts";
import { PEEK_DOCS, peekDoc } from "../../desktop/src/main/folder/peek-doc.ts";
import { nextBoxes, type Kept } from "./box-ids.ts";
import { WELCOME_DOC, welcomeText } from "../../desktop/src/shared/welcome-doc.ts";

/** The space's path: no folder on the Mac has it. */
export const BROWSER_SPACE = "kept in this browser";
export const BROWSER_SPACE_NAME = "In this browser";

type Doc = { text: string; created: number; changed: number };
type Marks = Record<string, string>;
type DocMap = {
  boxes: Kept[];
  positions: Record<string, { x: number; y: number }>;
  marks: Record<string, Marks>;
};

/** Where the space's docs and maps are kept: an object store each. */
export type Keep = {
  load: () => Promise<{
    docs: Record<string, Doc>;
    maps: Record<string, DocMap>;
    folders: string[];
    /** The welcome doc was offered to this space once already. */
    welcomed: boolean;
  }>;
  put: (kind: "docs" | "maps", key: string, value: unknown) => void;
  drop: (kind: "docs" | "maps", key: string) => void;
  setFolders: (folders: string[]) => void;
  setWelcomed: () => void;
};

/** A hash of a doc's text, for `doc:save`'s compare-and-swap. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(16)}-${String(text.length)}`;
}

const mint = () => `b${Math.random().toString(36).slice(2, 10)}`;
const fileName = (rel: string) => rel.split("/").pop() ?? rel;

export async function browserSpace(keep: Keep, now: () => number = Date.now) {
  const kept = await keep.load();
  const docs = new Map<string, Doc>(Object.entries(kept.docs));
  const maps = new Map<string, DocMap>(Object.entries(kept.maps));
  const folders = new Set(kept.folders);
  /** The welcome doc written into this space just now, opened first (`welcome` below). */
  let welcomed: string | null = null;
  let offered = kept.welcomed;

  const state = (): FolderState => {
    const paths = [...docs.keys()].sort();
    const parents = paths.flatMap((p) => {
      const parts = p.split("/").slice(0, -1);
      return parts.map((_, i) => parts.slice(0, i + 1).join("/"));
    });
    return {
      name: BROWSER_SPACE_NAME,
      path: BROWSER_SPACE,
      mode: "writable",
      reason: null,
      docs: paths,
      folders: [...new Set([...folders, ...parents])].sort(),
      files: [],
      times: Object.fromEntries(
        paths.map((p) => [p, [docs.get(p)?.changed ?? 0, docs.get(p)?.created ?? 0]]),
      ),
      truncated: false,
      cloud: null,
      gitInCloud: false,
      offloaded: [],
      conflicts: [],
      ...(welcomed ? { welcome: welcomed } : {}),
    };
  };

  const write = (rel: string, doc: Doc) => {
    docs.set(rel, doc);
    keep.put("docs", rel, doc);
  };
  const mapOf = (rel: string): DocMap => maps.get(rel) ?? { boxes: [], positions: {}, marks: {} };
  const keepMap = (rel: string, m: DocMap) => {
    maps.set(rel, m);
    keep.put("maps", rel, m);
  };
  /** A doc's path as asked, or why it can't be one. */
  const docPath = (asked: string): string | { reason: string } => {
    let rel: string;
    try {
      rel = normalizeDocPath(asked);
    } catch (e) {
      return { reason: (e as Error).message };
    }
    if (!rel.toLowerCase().endsWith(".md")) return { reason: "A doc's name ends in .md." };
    if (rel.split("/").some((part) => part.startsWith(".") || /[\\:]/.test(part)))
      return { reason: "That name can't be a doc's." };
    return rel;
  };

  /** A doc made from text, as the Mac app makes one (search.ts's createDoc). */
  const create = (asked: string, body = "") => {
    const rel = docPath(asked);
    if (typeof rel !== "string") return { kind: "failed" as const, reason: rel.reason };
    if (docs.has(rel)) return { kind: "failed" as const, reason: `${rel} already exists.` };
    const at = now();
    write(rel, {
      text: `# ${fileName(rel).replace(/\.md$/i, "")}\n\n${body}`,
      created: at,
      changed: at,
    });
    return { kind: "created" as const, path: rel, folder: state() };
  };

  const handlers: Record<string, (req: never) => unknown> = {
    "folder:current": () => state(),
    "spaces:open": () => ({ error: null }),
    "doc:open": ({ path: asked }: { path: string }) => {
      const doc = docs.get(asked);
      if (!doc) return { kind: "failed", reason: `${asked} isn't in this browser.` };
      return {
        kind: "doc",
        path: asked,
        text: doc.text,
        mode: "editable",
        note: null,
        hash: hash(doc.text),
      };
    },
    "doc:read": ({ path: asked }: { path: string }) => ({ text: docs.get(asked)?.text ?? null }),
    "doc:save": ({ path: rel, text, base }: { path: string; text: string; base: string }) => {
      const doc = docs.get(rel);
      if (!doc) return { kind: "failed", reason: `${rel} isn't in this browser.` };
      if (hash(doc.text) !== base) return { kind: "changed" };
      write(rel, { ...doc, text, changed: now() });
      return { kind: "saved", hash: hash(text) };
    },
    "doc:shown": () => ({ kept: true }),
    "doc:kept": () => ({ ok: true }),
    "doc:create": ({ path: asked, body }: { path: string; body?: string }) => create(asked, body),
    "folder:create": ({ path: asked }: { path: string }) => {
      const rel = asked.replace(/^\/+|\/+$/g, "");
      if (!rel || rel.split("/").some((p) => p.startsWith(".") || p === ".."))
        return { kind: "failed", reason: "That name can't be a folder's." };
      folders.add(rel);
      keep.setFolders([...folders]);
      return { kind: "created", path: rel, folder: state() };
    },
    "file:move": ({ from, to }: { from: string; to: string }) => {
      const moves = [...docs.keys()]
        .filter((p) => p === from || p.startsWith(`${from}/`))
        .map((p) => ({ from: p, to: to + p.slice(from.length) }));
      if (moves.length === 0) return { kind: "failed", reason: `${from} isn't in this browser.` };
      if (moves.some((m) => docs.has(m.to) && m.to !== m.from))
        return { kind: "failed", reason: `${to} already exists.` };
      for (const m of moves) {
        const doc = docs.get(m.from);
        if (!doc) continue;
        docs.delete(m.from);
        keep.drop("docs", m.from);
        write(m.to, doc);
        const map = maps.get(m.from);
        if (map) {
          maps.delete(m.from);
          keep.drop("maps", m.from);
          keepMap(m.to, map);
        }
      }
      if (folders.delete(from)) {
        folders.add(to);
        keep.setFolders([...folders]);
      }
      return { kind: "moved", to, docs: moves, folder: state() };
    },
    "file:trash": ({ path: rel }: { path: string }) => {
      const gone = [...docs.keys()].filter((p) => p === rel || p.startsWith(`${rel}/`));
      for (const p of gone) {
        docs.delete(p);
        keep.drop("docs", p);
        maps.delete(p);
        keep.drop("maps", p);
      }
      if (folders.delete(rel)) keep.setFolders([...folders]);
      return { kind: "trashed", docs: gone, trashed: null, folder: state() };
    },
    // A box keeps its ID through edits; its place and marks go with the ID.
    "map:read": ({ path: rel, text }: { path: string; text: string }) => {
      const tree = buildSectionTree(text, { fileName: fileName(rel) });
      const m = mapOf(rel);
      const boxes = nextBoxes(m.boxes, tree.sections, (from) => from, mint);
      keepMap(rel, { ...m, boxes });
      const marks = Object.fromEntries(
        boxes.map((b, i) => [
          b.id,
          { ...(m.marks[b.id] ?? {}), ...(tree.sections[i]?.marks ?? {}) },
        ]),
      );
      return { ids: boxes.map((b) => b.id), positions: { ...m.positions }, marks };
    },
    "map:save": ({
      path: rel,
      positions,
    }: {
      path: string;
      positions: Record<string, { x: number; y: number } | null>;
    }) => {
      const m = mapOf(rel);
      const next = { ...m.positions };
      for (const [id, at] of Object.entries(positions)) {
        if (at) next[id] = at;
        else Reflect.deleteProperty(next, id);
      }
      keepMap(rel, { ...m, positions: next });
      return { ok: true };
    },
    "map:mark": (
      req: { path: string; section: string } & Record<string, string | null | undefined>,
    ) => {
      const m = mapOf(req.path);
      const now = { ...(m.marks[req.section] ?? {}) };
      for (const k of ["status", "owner", "priority", "issue", "due", "color", "together", "ask"]) {
        const v = req[k];
        if (v === undefined) continue;
        if (v) now[k] = v;
        else Reflect.deleteProperty(now, k);
      }
      keepMap(req.path, { ...m, marks: { ...m.marks, [req.section]: now } });
      return { ok: true };
    },
    "link:text": () => ({ link: null }),
  };

  return {
    state,
    handlers,
    /** Once per space: an empty one starts on the welcome doc, without the drawing it can't keep. */
    welcome() {
      if (offered) return;
      offered = true;
      keep.setWelcomed();
      if (docs.size > 0) return;
      const at = now();
      write(WELCOME_DOC, { text: welcomeText({ drawing: false }), created: at, changed: at });
      welcomed = WELCOME_DOC;
    },
    /** Its newest docs, as Open a space draws a space it rests on (space-peek.ts). */
    peek: () =>
      [...docs]
        .sort(([, a], [, b]) => b.changed - a.changed)
        .slice(0, PEEK_DOCS)
        .map(([rel, d]) => peekDoc(d.text, rel)),
    /** The old web map, with its boxes and places, brought in once as Map.md (PR 950 retired it). */
    seed(old: { text: string; boxes: Kept[]; positions: DocMap["positions"] } | null) {
      // Nothing to bring in, or a space already: a person starts from the first screen.
      if (docs.size > 0 || !old?.text.trim()) return;
      const made = create("Map.md");
      if (made.kind !== "created") return;
      const doc = docs.get("Map.md");
      if (doc) write("Map.md", { ...doc, text: old.text });
      keepMap("Map.md", { boxes: old.boxes, positions: old.positions, marks: {} });
    },
  };
}
export type BrowserSpace = Awaited<ReturnType<typeof browserSpace>>;

/** The space's keep in IndexedDB: docs, maps and folders, each written as it changes. */
export function indexedKeep(name = "anur-browser-space"): Keep {
  const db = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      for (const s of ["docs", "maps", "meta"]) request.result.createObjectStore(s);
    };
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error("This browser won't keep the space."));
    };
  });
  const all = async <T>(store: string): Promise<Record<string, T>> => {
    const d = await db;
    return new Promise((resolve, reject) => {
      const out: Record<string, T> = {};
      const cursor = d.transaction(store).objectStore(store).openCursor();
      cursor.onsuccess = () => {
        const c = cursor.result;
        if (!c) {
          resolve(out);
          return;
        }
        out[c.key as string] = c.value as T;
        c.continue();
      };
      cursor.onerror = () => {
        reject(cursor.error ?? new Error("The space couldn't be read."));
      };
    });
  };
  const change = (store: string, run: (s: IDBObjectStore) => void) => {
    void db.then((d) => {
      run(d.transaction(store, "readwrite").objectStore(store));
    });
  };
  return {
    load: async () => {
      const [docs, maps, meta] = await Promise.all([
        all<Doc>("docs"),
        all<DocMap>("maps"),
        all<unknown>("meta"),
      ]);
      const folders = Array.isArray(meta.folders) ? (meta.folders as string[]) : [];
      return { docs, maps, folders, welcomed: meta.welcomed === true };
    },
    put: (kind, key, value) => {
      change(kind, (s) => s.put(value, key));
    },
    drop: (kind, key) => {
      change(kind, (s) => s.delete(key));
    },
    setFolders: (list) => {
      change("meta", (s) => s.put(list, "folders"));
    },
    setWelcomed: () => {
      change("meta", (s) => s.put(true, "welcomed"));
    },
  };
}
