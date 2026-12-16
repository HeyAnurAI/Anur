import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildSectionTree, issueDescription, ownerWritable, type TrackerNew } from "@anur/core";
import type { FolderState, Request, Response } from "../../shared/ipc-contract.ts";
import type { TrackerCall } from "../../shared/space-calls.ts";
import { linkTo } from "../folder/anur-links.ts";
import { writeIssueMarks } from "../folder/heading-marks.ts";
import { peopleIn, setPerson } from "../folder/people.ts";
import type { Plugins } from "../plugins/plugins.ts";
import { readLinked } from "./read-linked.ts";
import { statusAt, Trackers } from "./trackers.ts";

/**
 * A folder's task trackers, such as Linear: headings linked to issues, kept in step both
 * ways. The Mac app's main and Anur Connect's host (Design - Web Spaces) both run them,
 * with the same code; each says where it keeps what was last agreed and how a page hears.
 */
export function folderTrackers(h: {
  plugins: () => Plugins;
  /** The folder as a window or page has it open; null when none does. */
  folderAt: (folder: string) => FolderState | null;
  device: () => string | null;
  /** Where the last agreed issue fields live, on this Mac: never in the folder. */
  dataDir: string;
  /** Writes to one doc, one at a time, as its map's are. */
  inOrder: <T>(key: string, run: () => Promise<T>) => Promise<T>;
  /** Anur wrote a doc: its history follows, and no chat counts it as its own change. */
  wrote: (folder: FolderState, rel: string, text: string) => void;
  changed: (folder: string) => void;
  told: (folder: string, text: string) => void;
}): Trackers {
  const agreedFile = (folder: string) =>
    path.join(
      h.dataDir,
      "tracker-sync",
      `${createHash("sha256").update(folder).digest("hex").slice(0, 32)}.json`,
    );
  return new Trackers({
    running: (f) => h.plugins().trackers(f),
    docs: (f) => {
      const at = h.folderAt(f);
      return at?.mode === "writable" ? at.docs : [];
    },
    read: readLinked,
    write: (f, rel, statuses) =>
      h.inOrder(`${f}\u0000${rel}`, async () => {
        const at = h.folderAt(f);
        if (at?.mode !== "writable" || !at.docs.includes(rel)) return false;
        const r = await writeIssueMarks(f, rel, statuses);
        if (r.text === null) return false;
        // A page that has the doc open takes it as a change made outside it.
        h.wrote(at, rel, r.text);
        return true;
      }),
    changed: (f) => {
      h.changed(f);
    },
    home: (f, plugin) => {
      const plugins = h.plugins();
      const id = plugins.kept(f, plugin, "home");
      const name = plugins.kept(f, plugin, "homeName");
      const by = plugins.kept(f, plugin, "homeBy");
      return typeof id === "string" && id
        ? { id, name: typeof name === "string" ? name : id, by: typeof by === "string" ? by : "" }
        : null;
    },
    setHome: async (f, plugin, home) => {
      const plugins = h.plugins();
      await plugins.setValue(f, plugin, "home", home.id);
      await plugins.setValue(f, plugin, "homeName", home.name);
      await plugins.setValue(f, plugin, "homeBy", home.by);
    },
    ownerKey: async (f, person) => {
      const name = person.name.trim().toLowerCase();
      const hit = (await peopleIn(f)).find(
        (p) => p.name.toLowerCase() === name || p.key.toLowerCase() === name,
      );
      if (hit) return hit.key;
      // Someone not in the space yet comes in, as the team's people do.
      const me = h.device();
      if (!me || h.folderAt(f)?.mode !== "writable" || !ownerWritable(person.name)) return null;
      await setPerson(f, me, person.name.trim(), null);
      return person.name.trim();
    },
    ownerPerson: async (f, key) => {
      const hit = (await peopleIn(f)).find((p) => p.key === key);
      return { name: hit?.name ?? key, email: null };
    },
    loadAgreed: async (f) =>
      JSON.parse(await readFile(agreedFile(f), "utf8")) as Record<string, never>,
    saveAgreed: async (f, agreed) => {
      const file = agreedFile(f);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, JSON.stringify(agreed));
    },
    told: (f, text) => {
      h.told(f, text);
    },
    addPeople: async (f, names) => {
      const me = h.device();
      if (!me || h.folderAt(f)?.mode !== "writable") return;
      const known = new Set(
        (await peopleIn(f)).flatMap((p) => [p.name.toLowerCase(), p.key.toLowerCase()]),
      );
      // A name that can't be an owner mark (an email) isn't brought in: tasks couldn't be theirs.
      for (const name of names)
        if (!known.has(name.toLowerCase()) && ownerWritable(name))
          await setPerson(f, me, name, null);
    },
  });
}

/**
 * A new issue's description, from the box it's made from: where it sits, its
 * text and its parent's, and the https Anur link back to it (core's `issueDescription`).
 */
async function describeIssue(
  folder: string,
  from: { doc: string; text: string; path: string[] },
): Promise<string> {
  const tree = buildSectionTree(from.text, { fileName: path.basename(from.doc) });
  const index = tree.sections.findIndex(
    (s) => s.path.length === from.path.length && s.path.every((p, i) => p === from.path[i]),
  );
  if (index <= 0) return "";
  const link = await linkTo(folder, from.doc, from.path.at(-1) ?? null).catch(() => null);
  return issueDescription(from.text, tree, index, link);
}

/** What a new issue starts with: the box's description and its status, so the sync doesn't take Linear's default back. */
export async function newIssueFrom(
  folder: string,
  from: { doc: string; text: string; path: string[] },
): Promise<TrackerNew | undefined> {
  const description = await describeIssue(folder, from).catch(() => "");
  const status = statusAt(from.text, path.basename(from.doc), from.path);
  const more: TrackerNew = {
    ...(description ? { description } : {}),
    ...(status ? { status } : {}),
  };
  return Object.keys(more).length ? more : undefined;
}

export type TrackerHandlers = {
  [C in TrackerCall]: (request: Request<C>, client: number) => Response<C> | Promise<Response<C>>;
};

/** Trackers' requests, answered for the folder a window has open. */
export function trackerRequests(h: {
  folderOf: (client: number) => FolderState | null;
  trackers: () => Trackers;
  /** Who is acting, by name, for what a tracker records. */
  personName: (folder: FolderState) => Promise<string>;
  /** The folder's people changed: someone came in with a tracker's home. */
  peopleChanged: (client: number) => void;
}): TrackerHandlers {
  return {
    "tracker:view": async ({ urls }, client) => {
      const folder = h.folderOf(client);
      if (!folder) return { trackers: [], links: [] };
      const trackers = h.trackers();
      // The first map to ask starts the folder's read; later ones stand on it.
      if (trackers.has(folder.path)) void trackers.sync(folder.path);
      return trackers.view(folder.path, urls);
    },
    "tracker:connect": async ({ plugin }, client) => {
      const folder = h.folderOf(client);
      if (!folder) return { connected: false, error: "Open a folder first." };
      try {
        const by = await h.personName(folder);
        return {
          connected: (await h.trackers().connect(folder.path, plugin, by)).connected,
          error: null,
        };
      } catch (e) {
        return { connected: false, error: e instanceof Error ? e.message : String(e) };
      }
    },
    "tracker:disconnect": async ({ plugin }, client) => {
      const folder = h.folderOf(client);
      if (!folder) return { ok: false };
      return {
        ok: await h
          .trackers()
          .disconnect(folder.path, plugin)
          .then(
            () => true,
            () => false,
          ),
      };
    },
    "tracker:create": async ({ plugin, title, place, from }, client) => {
      const folder = h.folderOf(client);
      if (!folder) return { issue: null, error: "Open a folder first." };
      try {
        return {
          issue: await h
            .trackers()
            .create(
              folder.path,
              plugin,
              title,
              place,
              from ? await newIssueFrom(folder.path, from) : undefined,
            ),
          error: null,
        };
      } catch (e) {
        return { issue: null, error: e instanceof Error ? e.message : String(e) };
      }
    },
    "tracker:set-status": async ({ url, status }, client) => {
      const folder = h.folderOf(client);
      if (!folder) return { ok: false, error: "Open a folder first." };
      try {
        await h.trackers().setStatus(folder.path, url, status);
        return { ok: true, error: null };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) };
      }
    },
    "tracker:search": async ({ plugin, query }, client) => {
      const folder = h.folderOf(client);
      if (!folder) return { issues: [], error: "Open a folder first." };
      try {
        return { issues: await h.trackers().search(folder.path, plugin, query), error: null };
      } catch (e) {
        return { issues: [], error: e instanceof Error ? e.message : String(e) };
      }
    },
    "tracker:set-home": async ({ plugin, place }, client) => {
      const folder = h.folderOf(client);
      if (!folder || folder.mode !== "writable")
        return { error: "This space can't be changed here." };
      try {
        const by = await h.personName(folder);
        await h.trackers().setHome(folder.path, plugin, place, by);
        h.peopleChanged(client);
        return { error: null };
      } catch (e) {
        return { error: e instanceof Error ? e.message : String(e) };
      }
    },
    "tracker:sync": async (_, client) => {
      const folder = h.folderOf(client);
      const trackers = h.trackers();
      if (!folder || !trackers.has(folder.path)) return { ok: false };
      await trackers.sync(folder.path, true);
      return { ok: true };
    },
  };
}
