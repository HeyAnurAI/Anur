import { readFile, realpath } from "node:fs/promises";
import type { CreatedProperties } from "@anur/core";
import path from "node:path";
import type {
  Channel,
  EventName,
  EventPayload,
  FolderState,
  Request,
  Response,
} from "../../shared/ipc-contract.ts";
import { DocWatcher, type OutsideChange } from "./doc-watcher.ts";
import { FolderWatch } from "./folder-watch.ts";
import type { FolderService } from "./folder-service.ts";
import { createFolder, duplicateDoc, moveEntry, restoreEntry, trashEntry } from "./file-ops.ts";
import { openDoc } from "./open-doc.ts";
import { linkTo } from "./anur-links.ts";
import type { HomeVersions } from "./home-versions.ts";
import { inOrder } from "./in-order.ts";
import { MapLayouts } from "./map-layout.ts";
import { MapMarks } from "./map-marks.ts";
import { MapInk } from "./map-ink.ts";
import { TableWidths } from "./table-widths.ts";
import { planLinkUpdates } from "./link-updates.ts";
import { docsBefore } from "@anur/core";
import { writeFileAtomic } from "../../vault/anur-folder.ts";
import { marksById, writeHeadingMarks } from "./heading-marks.ts";
import { createDoc } from "./search.ts";
import { isInTrash, trashTelling } from "./system-trash.ts";
import { retitleMoved } from "./title-follows.ts";
import { forgetFolder, readRecent } from "./recent.ts";
import { saveDoc } from "./save-doc.ts";
import { peekSpace } from "./space-peek.ts";
import { onGitHub, spacesIn } from "./spaces.ts";

/**
 * A space's folder and doc requests, with no Electron (Design - Web Spaces §5):
 * the Mac app's main answers its windows with them, and Anur Connect's agent
 * host its paired page. A client is a window, or a page, by number.
 */

/** What only the Mac app does around these requests; Connect leaves them out. */
export type SpaceHooks = {
  /**
   * The folder's section IDs and history (18.15.2), kept by both the Mac app and
   * Anur Connect; null for a read-only folder. The map's IDs, layout and marks need it.
   */
  versionsFor?: (folder: FolderState) => HomeVersions | null;
  /** This install's device ID, which a map's layout is kept under; null until known. */
  device?: () => string | null;
  /** A line for the log, as `scope`: what a step did. */
  log?: (scope: string, message: string) => void;
  send: <E extends EventName>(client: number, event: E, payload: EventPayload<E>) => void;
  /** A doc read for a client's page. */
  opened?: (folder: FolderState, doc: { path: string; text: string; mode: string }) => void;
  /** A client's page moved off a doc, to another or to none. */
  left?: (folder: FolderState, rel: string) => void;
  /** The doc in front in a client's window changed: its path, or null for none. */
  front?: (folder: FolderState, rel: string | null) => void;
  /** A client's page wrote a doc. */
  saved?: (folder: FolderState, request: Request<"doc:save">) => void;
  /** A watched doc changed outside Anur, told before the page hears it. */
  outside?: (folder: FolderState, change: OutsideChange) => void;
  /** The folder's lists were read again after a change on disk, before the page hears it. */
  listed?: (client: number, before: FolderState, now: FolderState) => Promise<void>;
  /** Who makes a new doc, and when, as its properties; none without. */
  createdBy?: (folder: FolderState) => Promise<CreatedProperties | null>;
  /** A doc Anur itself wrote, as a new one, so no thread counts it as its own change. */
  wrote?: (folder: FolderState, rel: string, text: string) => void;
  /** Docs moved in Anur: their history, threads and decisions follow them. */
  moved?: (folder: FolderState, docs: readonly { from: string; to: string }[]) => Promise<void>;
  /**
   * Move a file to the system Trash and say where it went, for Undo; null when that isn't
   * known. Without one, macOS's own, or a failure where it can't.
   */
  trash?: (full: string) => Promise<string | null>;
};

/** The Trash as macOS answers it, saying where an item went (system-trash.ts). */
async function macTrash(full: string): Promise<string | null> {
  const place = await trashTelling(full);
  if (place) return place;
  throw new Error("It couldn't be moved to the Trash.");
}

type Handlers = {
  [
    C in
      | "folder:current"
      | "doc:open"
      | "doc:read"
      | "doc:shown"
      | "doc:kept"
      | "doc:save"
      | "doc:create"
      | "folder:create"
      | "file:move"
      | "file:duplicate"
      | "file:trash"
      | "file:restore"
      | "link:text"
      | "map:read"
      | "map:mark"
      | "map:save"
      | "map:ink"
      | "map:ink-change"
      | "table:widths"
      | "table:set-widths"
      | "links:update"
  ]: (request: Request<C>, client: number) => Response<C> | Promise<Response<C>>;
};

const lists = (f: FolderState) => JSON.stringify([f.docs, f.folders, f.files, f.offloaded]);

export class SpaceRequests {
  /** Each client's doc in front; none while a web page, the space or the system map is. */
  readonly shown = new Map<number, string>();
  /** Each client's open doc and the docs kept behind its other tabs (2.17). */
  readonly docWatcher: DocWatcher;
  /** Files added, moved or removed outside Anur, as in Finder: the files panel catches up. */
  readonly folderWatch: FolderWatch;

  constructor(
    readonly folders: FolderService,
    private readonly hooks: SpaceHooks,
  ) {
    this.docWatcher = new DocWatcher((client, change) => {
      const folder = folders.current(client);
      if (folder && change.kind === "changed") {
        // Section IDs follow the change first, then the Mac app's own steps.
        const ids = hooks.versionsFor?.(folder) ?? null;
        void Promise.resolve(ids?.outside(change.path, change.text))
          .then(() => hooks.outside?.(folder, change))
          .catch((e: unknown) => {
            hooks.log?.("versions", `${change.path} not followed: ${String(e)}`);
          });
      }
      hooks.send(client, "doc:changed", change);
    });
    this.folderWatch = new FolderWatch((client) => {
      void this.relist(client);
    });
  }

  private async relist(client: number): Promise<void> {
    const before = this.folders.current(client);
    const now = await this.folders.refresh(client);
    if (!before || !now) return;
    await this.hooks.listed?.(client, before, now);
    if (lists(before) !== lists(now)) this.hooks.send(client, "folder:changed", now);
  }

  /** A client's page moved off `rel`. */
  private leave(folder: FolderState, client: number, next: string | null): void {
    const before = this.shown.get(client);
    if (before && before !== next) this.left(folder, before);
  }

  /** A client's doc in front is `rel` now, or none: kept, and told to whoever follows the page. */
  private setShown(client: number, rel: string | null): void {
    if ((this.shown.get(client) ?? null) === rel) return;
    if (rel) this.shown.set(client, rel);
    else this.shown.delete(client);
    const folder = this.folders.current(client);
    if (folder) this.hooks.front?.(folder, rel);
  }

  /** A doc's typing session ends (2.24): its history keeps it as one version. */
  private left(folder: FolderState, rel: string): void {
    void this.versionsFor(folder)?.endSession(rel);
    this.hooks.left?.(folder, rel);
  }

  /** A doc map's saves and reads, in the order asked. */
  /** A doc map's writes, and a tracker's to its doc, one at a time each. */
  readonly mapInOrder = inOrder();
  private versionsFor(folder: FolderState): HomeVersions | null {
    return this.hooks.versionsFor?.(folder) ?? null;
  }
  private device(): string | null {
    return this.hooks.device?.() ?? null;
  }

  readonly handlers: Handlers = {
    "folder:current": (_req, client) => this.folders.current(client),
    "doc:open": async ({ path: requested }, client) => {
      const folder = this.folders.current(client);
      if (!folder) return { kind: "failed", reason: "No folder is open." };
      const opened = await openDoc(folder, requested);
      if (opened.kind === "doc") {
        // Moving to another doc ends the typing session on the one before (2.24).
        this.leave(folder, client, opened.path);
        this.setShown(client, opened.path);
        // Beside the docs kept behind other tabs, which go on being watched (doc:kept).
        this.docWatcher.watch(client, folder.path, opened.path, opened.hash);
        // Its sections get their IDs, then the Mac app's own steps.
        const ids = opened.mode === "editable" ? this.versionsFor(folder) : null;
        void Promise.resolve(ids?.opened(opened.path, opened.text))
          .then(() => this.hooks.opened?.(folder, opened))
          .catch((e: unknown) => {
            this.hooks.log?.("versions", `${opened.path} not read: ${String(e)}`);
          });
      }
      return opened;
    },
    "doc:read": async ({ path: requested }, client) => {
      const folder = this.folders.current(client);
      if (!folder) return { text: null };
      const read = await openDoc(folder, requested).catch(() => null);
      return { text: read?.kind === "doc" ? read.text : null };
    },
    "doc:shown": ({ path: rel }, client) => {
      const folder = this.folders.current(client);
      // No doc in front: none is open, so an agent's edit in Auto lands in its file, here,
      // rather than waiting on a page that stands down behind another tab.
      if (rel === null) {
        if (folder) this.leave(folder, client, null);
        this.setShown(client, null);
        return { kept: false };
      }
      // Its page followed every change while behind, so there's nothing to read.
      if (!folder || !this.docWatcher.has(client, rel)) return { kept: false };
      this.leave(folder, client, rel);
      this.setShown(client, rel);
      return { kept: true };
    },
    "doc:kept": ({ paths }, client) => {
      const shown = this.shown.get(client);
      this.docWatcher.keepOnly(client, shown ? [...paths, shown] : paths);
      return { ok: true };
    },
    "doc:save": async (request, client) => {
      const folder = this.folders.current(client);
      if (!folder) return { kind: "failed", reason: "No folder is open." };
      const saved = await saveDoc(folder, request);
      if (saved.kind === "saved") {
        this.docWatcher.setHash(client, request.path, saved.hash);
        void this.versionsFor(folder)?.saved(request.path, request.text);
        this.hooks.saved?.(folder, request);
      }
      return saved;
    },
    "doc:create": async ({ path: requested, body }, client) => {
      const folder = this.folders.current(client);
      if (!folder) return { kind: "failed", reason: "No folder is open." };
      const by = (await this.hooks.createdBy?.(folder)) ?? null;
      const made = await createDoc(folder, requested, by, body);
      if (made.kind === "failed") return made;
      const text = await readFile(path.join(folder.path, made.path), "utf8").catch(() => null);
      if (text !== null) this.hooks.wrote?.(folder, made.path, text);
      return this.withFolder(client, { kind: "created" as const, path: made.path });
    },
    "folder:create": async ({ path: requested }, client) => {
      const folder = this.folders.current(client);
      if (!folder) return { kind: "failed", reason: "No folder is open." };
      const made = await createFolder(folder, requested);
      if (made.kind === "failed") return made;
      return this.withFolder(client, made);
    },
    "file:move": async ({ from, to }, client) => {
      const folder = this.folders.current(client);
      if (!folder) return { kind: "failed", reason: "No folder is open." };
      const moved = await moveEntry(folder, from, to);
      if (moved.kind === "failed") return moved;
      this.letGoOf(
        client,
        moved.docs.map((d) => d.from),
      );
      // A renamed doc's title follows its new name, where it matched the old one.
      await retitleMoved(folder.path, moved.docs);
      // Docs keep their IDs, history and threads under their new names.
      await this.versionsFor(folder)?.moved(moved.docs.filter((d) => /\.md$/i.test(d.to)));
      await this.hooks.moved?.(folder, moved.docs);
      return this.withFolder(client, moved);
    },
    "file:duplicate": async ({ path: requested }, client) => {
      const folder = this.folders.current(client);
      if (!folder) return { kind: "failed", reason: "No folder is open." };
      const made = await duplicateDoc(folder, requested);
      if (made.kind === "failed") return made;
      return this.withFolder(client, made);
    },
    "file:trash": async ({ path: requested }, client) => {
      const folder = this.folders.current(client);
      if (!folder) return { kind: "failed", reason: "No folder is open." };
      const gone = await trashEntry(folder, requested, this.hooks.trash ?? macTrash);
      if (gone.kind === "failed") return gone;
      this.letGoOf(client, gone.docs);
      return this.withFolder(client, gone);
    },
    "map:read": async ({ path: doc, text }, client) => {
      const folder = this.folders.current(client);
      const ids = folder ? this.versionsFor(folder) : null;
      if (!folder || !ids || !this.device() || !folder.docs.includes(doc))
        return { ids: [], positions: {} };
      // Checked just above: there is one.
      const me = this.device() ?? "";
      return this.mapInOrder(`${folder.path}\u0000${doc}`, async () => {
        const at = await ids.locate(doc, text);
        if (!at) return { ids: [], positions: {} };
        const home = path.join(folder.path, ids.homeOfDoc(doc));
        const marks = marksById(at.tree, at.ids);
        // Marks kept in .anur before they moved to the end of each heading (2026-12-02):
        // written into the file once, where its heading has none yet, then gone from .anur.
        const legacy = new MapMarks(home, me);
        const old = folder.mode === "writable" ? await legacy.read(at.doc) : {};
        if (Object.keys(old).length) {
          const changes = Object.entries(old).flatMap(([id, patch]) =>
            marks[id] ? [] : [{ id, patch }],
          );
          const r = await writeHeadingMarks(
            folder.path,
            doc,
            (rel, t) => ids.locate(rel, t),
            changes,
            false,
          );
          if (r.text !== null) {
            void ids.saved(doc, r.text);
            this.hooks.wrote?.(folder, doc, r.text);
          }
          changes.forEach((c, i) => {
            if (r.done[i]) marks[c.id] = { ...c.patch };
          });
          // Once the file is read: a mark whose heading is gone goes with it, and none comes back
          // over a sign someone takes out in Obsidian.
          if (r.before !== null) await legacy.clear(at.doc);
        }
        return {
          ids: at.ids,
          positions: await new MapLayouts(home, me).read(at.doc),
          marks,
        };
      });
    },

    "map:mark": async ({ path: doc, text, section, ...mark }, client) => {
      const folder = this.folders.current(client);
      const ids = folder ? this.versionsFor(folder) : null;
      if (
        !folder ||
        folder.mode !== "writable" ||
        !ids ||
        !this.device() ||
        !folder.docs.includes(doc)
      )
        return { ok: false };
      return this.mapInOrder(`${folder.path}\u0000${doc}`, async () => {
        const at = await ids.locate(doc, text);
        if (!at?.ids.some((x) => x === section)) return { ok: false };
        // At the end of its heading in the file; the page, when it has the doc, writes its own.
        const r = await writeHeadingMarks(folder.path, doc, (rel, t) => ids.locate(rel, t), [
          { id: section, patch: mark },
        ]);
        if (r.text !== null) {
          void ids.saved(doc, r.text);
          this.hooks.wrote?.(folder, doc, r.text);
        }
        return { ok: r.done[0] ?? false };
      });
    },

    "links:update": async ({ moves }, client) => {
      const folder = this.folders.current(client);
      if (!folder || folder.mode !== "writable") return { docs: 0, links: 0, skipped: 0 };
      const changes = await planLinkUpdates(folder, moves);
      let docs = 0;
      let links = 0;
      let skipped = 0;
      const all = [...folder.docs, ...folder.files];
      const before = docsBefore(all, moves);
      for (const c of changes) {
        // An open doc is written by its page, so typing not yet saved stays and ⌘Z undoes it.
        const pages = [...this.shown].filter(
          ([win, rel]) => rel === c.rel && this.folders.current(win)?.path === folder.path,
        );
        if (pages.length > 0) {
          for (const [win] of pages)
            this.hooks.send(win, "links:rewrite", {
              path: c.rel,
              was: c.was,
              moves: [...moves],
              before,
              after: all,
            });
        } else {
          const full = path.join(folder.path, c.rel);
          // Changed since it was read: leave it rather than write over someone's edit.
          if ((await readFile(full, "utf8").catch(() => null)) !== c.text) {
            skipped++;
            continue;
          }
          await writeFileAtomic(full, c.next);
          void this.versionsFor(folder)?.wroteClosed(c.rel, c.next);
          this.hooks.wrote?.(folder, c.rel, c.next);
        }
        docs++;
        links += c.links;
      }
      return { docs, links, skipped };
    },
    "map:ink": async ({ path: doc, text }, client) => {
      const folder = this.folders.current(client);
      const ids = folder ? this.versionsFor(folder) : null;
      const me = this.device();
      if (!folder || !ids || !me || !folder.docs.includes(doc)) return { strokes: [] };
      const at = await ids.locate(doc, text);
      if (!at) return { strokes: [] };
      return {
        strokes: await new MapInk(path.join(folder.path, ids.homeOfDoc(doc)), me).read(at.doc),
      };
    },
    "map:ink-change": async ({ path: doc, text, add, erase }, client) => {
      const folder = this.folders.current(client);
      const ids = folder ? this.versionsFor(folder) : null;
      const me = this.device();
      if (!folder || folder.mode !== "writable" || !ids || !me || !folder.docs.includes(doc))
        return { ok: false };
      const at = await ids.locate(doc, text);
      if (!at) return { ok: false };
      await new MapInk(path.join(folder.path, ids.homeOfDoc(doc)), me).change(at.doc, add, erase);
      return { ok: true };
    },
    "table:set-widths": async ({ path: doc, text, tables }, client) => {
      const folder = this.folders.current(client);
      const ids = folder ? this.versionsFor(folder) : null;
      const me = this.device();
      if (!folder || !ids || !me || !folder.docs.includes(doc)) return { ok: false };
      if (folder.mode !== "writable") return { ok: false };
      return this.mapInOrder(`${folder.path}\u0000${doc}`, async () => {
        const at = await ids.locate(doc, text);
        if (!at) return { ok: false };
        await new TableWidths(path.join(folder.path, ids.homeOfDoc(doc)), me).write(at.doc, tables);
        return { ok: true };
      });
    },
    "table:widths": async ({ path: doc, text }, client) => {
      const folder = this.folders.current(client);
      const ids = folder ? this.versionsFor(folder) : null;
      const me = this.device();
      if (!folder || !ids || !me || !folder.docs.includes(doc)) return { tables: {} };
      return this.mapInOrder(`${folder.path}\u0000${doc}`, async () => {
        const at = await ids.locate(doc, text);
        if (!at) return { tables: {} };
        return {
          tables: await new TableWidths(path.join(folder.path, ids.homeOfDoc(doc)), me).read(
            at.doc,
          ),
        };
      });
    },

    "map:save": async ({ path: doc, text, positions, why }, client) => {
      const folder = this.folders.current(client);
      const ids = folder ? this.versionsFor(folder) : null;
      if (!folder || !ids || !this.device() || !folder.docs.includes(doc)) return { ok: false };
      // Checked just above: there is one.
      const me = this.device() ?? "";
      return this.mapInOrder(`${folder.path}\u0000${doc}`, async () => {
        const at = await ids.locate(doc, text);
        if (!at) return { ok: false };
        await new MapLayouts(path.join(folder.path, ids.homeOfDoc(doc)), me).write(
          at.doc,
          positions,
        );
        const cleared = Object.values(positions).filter((p) => p === null).length;
        // Which step saved which places, to trace a map that comes back laid out differently.
        if (why)
          this.hooks.log?.(
            "map",
            `${doc}: ${String(Object.keys(positions).length - cleared)} placed, ${String(cleared)} cleared (${why})`,
          );
        return { ok: true };
      });
    },
    "link:text": async ({ path: rel, heading, form }, client) => {
      const folder = this.folders.current(client);
      const known = folder && [...folder.docs, ...folder.files, ...folder.folders].includes(rel);
      return { link: known ? await linkTo(folder.path, rel, heading, form) : null };
    },
    "file:restore": async ({ path: requested, trashed }, client) => {
      const folder = this.folders.current(client);
      if (!folder) return { kind: "failed", reason: "No folder is open." };
      const back = await restoreEntry(folder, requested, trashed, isInTrash);
      if (back.kind === "failed") return back;
      return this.withFolder(client, back);
    },
  };

  /** A change's answer with the folder as it is now, read again; failed if it closed meanwhile. */
  private async withFolder<T extends object>(client: number, done: T) {
    const now = await this.folders.refresh(client);
    return now
      ? { ...done, folder: now }
      : { kind: "failed" as const, reason: "The folder closed." };
  }

  /** Watch a client's newly opened folder for changes made outside Anur. */
  watchFolder(client: number, folder: FolderState): void {
    this.folderWatch.start(client, folder.path);
  }

  /** A client's open or kept docs are moving or going: stop watching them, so they aren't reported gone. */
  letGoOf(client: number, docs: readonly string[]): void {
    const shown = this.shown.get(client);
    if (shown && docs.includes(shown)) this.setShown(client, null);
    for (const rel of docs) this.docWatcher.stopDoc(client, rel);
  }

  /** A client went: its page's doc is left and nothing of it is watched. */
  close(client: number): void {
    const folder = this.folders.current(client);
    const shown = this.shown.get(client);
    if (folder && shown) this.left(folder, shown);
    this.setShown(client, null);
    this.docWatcher.stop(client);
    this.folderWatch.stop(client);
  }

  stopAll(): void {
    this.docWatcher.stopAll();
  }

  /** Whether a client has this space open: a folder is known by its real path. */
  async isOpen(folder: string): Promise<boolean> {
    const real = await realpath(folder).catch(() => folder);
    return this.folders.windowFor(real) !== null;
  }

  /** Spaces opened before, most recent first, from the list in `dataDir` (spaces:list). */
  async list(dataDir: string): Promise<Response<"spaces:list">> {
    const roots = await spacesIn(await readRecent(dataDir).catch(() => []));
    return {
      spaces: await Promise.all(
        roots.map(async (p) => ({
          path: p,
          name: path.basename(p),
          github: await onGitHub(p),
          open: await this.isOpen(p),
        })),
      ),
    };
  }

  /** A listed space's newest docs (spaces:peek); null for a path not on the list in `dataDir`. */
  async peek(dataDir: string, at: string): Promise<Response<"spaces:peek">> {
    const roots = await spacesIn(await readRecent(dataDir).catch(() => []));
    if (!roots.includes(at)) return { docs: null };
    return { docs: await peekSpace(at).catch(() => null) };
  }

  /** A space off the list in `dataDir`; its folder and `.anur` stay (spaces:forget). */
  async forget(dataDir: string, at: string): Promise<Response<"spaces:forget">> {
    // The space you're in can't go from under its window: close the window first.
    if (await this.isOpen(at)) return { error: "It's open in a window. Close it first." };
    await forgetFolder(dataDir, at);
    return { error: null };
  }
}

/** The channels `SpaceRequests.handlers` answers. */
export const SPACE_CHANNELS = [
  "folder:current",
  "doc:open",
  "doc:read",
  "doc:shown",
  "doc:kept",
  "doc:save",
  "doc:create",
  "folder:create",
  "file:move",
  "file:duplicate",
  "file:trash",
  "file:restore",
  "link:text",
  "map:read",
  "map:mark",
  "map:save",
] as const satisfies readonly Channel[];
