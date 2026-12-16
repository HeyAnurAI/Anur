import { readFile } from "node:fs/promises";
import path from "node:path";
import type { FolderState, Request, Response } from "../../shared/ipc-contract.ts";
import type { FolderCall } from "../../shared/space-calls.ts";
import { TEMPLATE_FOLDER, TEMPLATES_MAX } from "../../shared/templates.ts";
import { writeFileAtomic } from "../../vault/anur-folder.ts";
import { SnapshotStore } from "../../vault/snapshot-store.ts";
import { withScene } from "../drawings/drawing-file.ts";
import { publicRepoFor } from "../public-repo.ts";
import { readEmbeddedBase } from "./bases.ts";
import type { HomeVersions } from "./home-versions.ts";
import type { Journal } from "./journal.ts";
import { planLinkUpdates } from "./link-updates.ts";
import type { RecoveryStore } from "./recovery.ts";
import { searchFolder } from "./search.ts";
import {
  devicesStillOpen,
  removeSnapshots,
  storageOf,
  unusedAttachments,
  unusedSnapshots,
} from "./storage.ts";

/**
 * A folder's requests beyond its docs and maps, answered for the folder a window has
 * open: the Mac app's main and Anur Connect's host (Design - Web Spaces) both serve
 * these, with the same code.
 */

export type FolderHandlers = {
  [C in FolderCall]: (request: Request<C>, client: number) => Response<C> | Promise<Response<C>>;
};

export type FolderHooks = {
  folderOf: (client: number) => FolderState | null;
  versionsFor: (folder: FolderState) => HomeVersions | null;
  device: () => string | null;
  /** A doc's notes kept while typing, and unsaved text kept for after a crash: in the app's data. */
  journal: () => Journal;
  recovery: () => RecoveryStore;
};

export function folderRequests(h: FolderHooks): FolderHandlers {
  return {
    "folder:search": async ({ query }, client) => {
      const folder = h.folderOf(client);
      if (!folder) return { matches: [], truncated: false, skipped: 0 };
      return searchFolder(folder, query);
    },
    "history:restored": async ({ path: rel, text, section, from }, client) => {
      const folder = h.folderOf(client);
      if (folder) await h.versionsFor(folder)?.restored(rel, text, section, from);
      return {};
    },
    "journal:drop": async ({ id }, client) => {
      const folder = h.folderOf(client);
      if (folder) await h.journal().drop(folder.path, id);
      return { ok: Boolean(folder) };
    },
    "journal:keep": async (entry, client) => {
      const folder = h.folderOf(client);
      if (!folder?.docs.includes(entry.path)) return { id: "" };
      return { id: (await h.journal().keep(folder.path, entry)).id };
    },
    "journal:list": async ({ path: doc }, client) => {
      const folder = h.folderOf(client);
      return { entries: folder ? await h.journal().list(folder.path, doc) : [] };
    },
    "links:plan": async ({ moves }, client) => {
      const folder = h.folderOf(client);
      if (!folder) return { docs: 0, links: 0 };
      const changes = await planLinkUpdates(folder, moves);
      return { docs: changes.length, links: changes.reduce((n, c) => n + c.links, 0) };
    },
    "recovery:clear": async ({ path: doc }, client) => {
      const folder = h.folderOf(client);
      if (folder) await h.recovery().clear(folder.path, doc);
      return { ok: Boolean(folder) };
    },
    "recovery:read": async ({ path: doc }, client) => {
      const folder = h.folderOf(client);
      return {
        entry: folder?.docs.includes(doc) ? await h.recovery().read(folder.path, doc) : null,
      };
    },
    "recovery:write": async ({ path: doc, text, saved }, client) => {
      const folder = h.folderOf(client);
      if (!folder?.docs.includes(doc)) return { ok: false };
      await h.recovery().write(folder.path, doc, { text, saved });
      return { ok: true };
    },
    "base:read": async ({ target, from }, client) => {
      const folder = h.folderOf(client);
      if (!folder) return { kind: "failed", reason: "No folder is open." };
      return readEmbeddedBase(folder, target, from);
    },
    "drawing:save": async ({ path: rel, scene }, client) => {
      const folder = h.folderOf(client);
      if (!folder || folder.mode !== "writable")
        return { ok: false, reason: "This folder is read-only." };
      const full = path.resolve(folder.path, rel);
      if (!full.startsWith(path.resolve(folder.path) + path.sep))
        return { ok: false, reason: "That drawing is outside this folder." };
      const text = await readFile(full, "utf8").catch(() => null);
      if (text === null) return { ok: false, reason: `${rel} is gone.` };
      await writeFileAtomic(full, withScene(text, rel, scene));
      return { ok: true, reason: null };
    },
    "templates:read": async (_request, client) => {
      const folder = h.folderOf(client);
      if (!folder) return { docs: [] };
      const paths = folder.docs
        .filter((d) => d.startsWith(TEMPLATE_FOLDER) && d.toLowerCase().endsWith(".md"))
        .slice(0, TEMPLATES_MAX);
      const docs = await Promise.all(
        paths.map(async (p) => {
          const text = await readFile(path.join(folder.path, p), "utf8").catch(() => null);
          return text === null ? null : { path: p, text: text.slice(0, 20_000) };
        }),
      );
      return { docs: docs.filter((d) => d !== null) };
    },
    "storage:clean": async (_, client) => {
      const folder = h.folderOf(client);
      const me = h.device();
      if (!folder || !me || folder.mode !== "writable")
        return { kind: "refused", reason: "Needs a folder Anur can write to." };
      if ((await devicesStillOpen(folder.path, me)).length > 0)
        return {
          kind: "refused",
          reason:
            "Another device has this folder open, or didn't quit cleanly. Quit Anur there first.",
        };
      const found = await unusedSnapshots(folder.path);
      // Each home keeps its own snapshots, a repo's in the repo's own .anur/.
      const removed = await removeSnapshots(folder.path, found, (home, hash) =>
        new SnapshotStore(path.join(folder.path, home, ".anur"), me).delete(
          hash as never,
          "cleanup",
        ),
      );
      return { kind: "ok", removed };
    },
    "storage:read": async (_, client) => {
      const folder = h.folderOf(client);
      const me = h.device();
      if (!folder || !me || folder.mode !== "writable")
        return { kinds: [], cleanable: { count: 0, bytes: 0 }, blockedBy: [], attachments: [] };
      const [kinds, unused, open, attachments] = await Promise.all([
        storageOf(folder.path),
        unusedSnapshots(folder.path),
        devicesStillOpen(folder.path, me),
        unusedAttachments(folder.path, folder.docs, folder.files),
      ]);
      return {
        kinds,
        cleanable: { count: unused.length, bytes: unused.reduce((n, s) => n + s.bytes, 0) },
        blockedBy: open.map((d) => ({ openedAt: d.openedAt || null })),
        attachments,
      };
    },
    "anur:publicRepo": async (_, client) => {
      const folder = h.folderOf(client);
      if (!folder || folder.mode !== "writable") return { folder: null, repo: null };
      return { folder: folder.path, repo: await publicRepoFor(folder.path) };
    },
  };
}
