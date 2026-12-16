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
import { createDoc } from "./search.ts";
import { isInTrash, trashTelling } from "./system-trash.ts";
import { retitleMoved } from "./title-follows.ts";
import { forgetFolder, readRecent } from "./recent.ts";
import { saveDoc } from "./save-doc.ts";
import { onGitHub, spacesIn } from "./spaces.ts";

/**
 * A space's folder and doc requests, with no Electron (Design - Web Spaces §5):
 * the Mac app's main answers its windows with them, and Anur Connect's agent
 * host its paired page. A client is a window, or a page, by number.
 */

/** What only the Mac app does around these requests; Connect leaves them out. */
export type SpaceHooks = {
  send: <E extends EventName>(client: number, event: E, payload: EventPayload<E>) => void;
  /** A doc read for a client's page. */
  opened?: (folder: FolderState, doc: { path: string; text: string; mode: string }) => void;
  /** A client's page moved off a doc, to another or to none. */
  left?: (folder: FolderState, rel: string) => void;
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
      if (folder && change.kind === "changed") hooks.outside?.(folder, change);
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
    if (before && before !== next) this.hooks.left?.(folder, before);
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
        this.shown.set(client, opened.path);
        // Beside the docs kept behind other tabs, which go on being watched (doc:kept).
        this.docWatcher.watch(client, folder.path, opened.path, opened.hash);
        this.hooks.opened?.(folder, opened);
      }
      return opened;
    },
    "doc:shown": ({ path: rel }, client) => {
      const folder = this.folders.current(client);
      // No doc in front: none is open, so an agent's edit in Auto lands in its file, here,
      // rather than waiting on a page that stands down behind another tab.
      if (rel === null) {
        if (folder) this.leave(folder, client, null);
        this.shown.delete(client);
        return { kept: false };
      }
      // Its page followed every change while behind, so there's nothing to read.
      if (!folder || !this.docWatcher.has(client, rel)) return { kept: false };
      this.leave(folder, client, rel);
      this.shown.set(client, rel);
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
    if (shown && docs.includes(shown)) this.shown.delete(client);
    for (const rel of docs) this.docWatcher.stopDoc(client, rel);
  }

  /** A client went: its page's doc is left and nothing of it is watched. */
  close(client: number): void {
    const folder = this.folders.current(client);
    const shown = this.shown.get(client);
    if (folder && shown) this.hooks.left?.(folder, shown);
    this.shown.delete(client);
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
] as const satisfies readonly Channel[];
