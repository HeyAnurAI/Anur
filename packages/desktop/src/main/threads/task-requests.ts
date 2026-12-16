import path from "node:path";
import { buildSectionTree } from "@anur/core";
import type { FolderState, Request, Response } from "../../shared/ipc-contract.ts";
import type { HomeVersions } from "../folder/home-versions.ts";
import { closedAt, myTasks } from "../folder/my-tasks.ts";
import { peopleIn } from "../folder/people.ts";
import { textOf } from "../folder/search.ts";
import type { Threads } from "./threads.ts";

/**
 * My tasks, answered for the folder a window has open: the Mac app's main and Anur
 * Connect's host (Design - Web Spaces) both serve these, with the same code.
 */
type TaskCall = "tasks:mine" | "task:execute" | "task:reopen";

export type TaskHandlers = {
  [C in TaskCall]: (request: Request<C>, client: number) => Response<C> | Promise<Response<C>>;
};

export type TaskHooks = {
  folderOf: (client: number) => FolderState | null;
  threadsFor: (folder: FolderState) => Threads | null;
  versionsFor: (folder: FolderState) => HomeVersions | null;
  /** This install's device ID, which says who "me" is among the folder's people. */
  device: () => string | null;
};

export function taskRequests(h: TaskHooks): TaskHandlers {
  return {
    "tasks:mine": async (_, client) => {
      const folder = h.folderOf(client);
      const device = h.device();
      if (!folder) return { tasks: [], closed: [] };
      const me = (await peopleIn(folder.path)).find((p) => device && p.devices.includes(device));
      const found = me ? await myTasks(folder, [me.key, me.handle ?? "", me.name]) : [];
      // A closed task shows for 7 days after it closed; when, its doc's versions say.
      const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
      const history = h.versionsFor(folder);
      const closed = (
        await Promise.all(
          found
            .filter((t) => t.closed)
            .map(async (t) => {
              const text = history ? await textOf(path.join(folder.path, t.doc)) : null;
              const versions =
                history && text !== null
                  ? await history.list(t.doc, text, t.path).catch(() => [])
                  : [];
              const at = t.marks.status ? closedAt(versions, t.marks.status) : null;
              return at && at >= since && t.marks.status
                ? [{ doc: t.doc, path: t.path, index: t.index, status: t.marks.status, at }]
                : [];
            }),
        )
      )
        .flat()
        .sort((a, b) => b.at.localeCompare(a.at));
      return {
        closed,
        tasks: found
          .filter((t) => !t.closed)
          .map((t) => ({
            doc: t.doc,
            path: t.path,
            index: t.index,
            status: t.marks.status ?? "pending",
            ...(t.marks.priority ? { priority: t.marks.priority } : {}),
            ...(t.marks.due ? { due: t.marks.due } : {}),
            ...(t.marks.issue ? { issue: t.marks.issue } : {}),
          })),
      };
    },
    "task:execute": async ({ path: doc, section, agent }, client) => {
      const folder = h.folderOf(client);
      const t = folder ? h.threadsFor(folder) : null;
      if (!folder || !t || !folder.docs.includes(doc))
        return { kind: "refused", reason: "That doc isn't in this space." };
      const text = await textOf(path.join(folder.path, doc));
      if (text === null) return { kind: "refused", reason: "That doc couldn't be read." };
      // The list may be a moment old: find the box by its headings when its place moved.
      const tree = buildSectionTree(text, { fileName: path.basename(doc) });
      const same = (p: readonly string[]) =>
        p.length === section.path.length && p.every((x, i) => x === section.path[i]);
      const s = same(tree.sections[section.index]?.path ?? [])
        ? tree.sections[section.index]
        : tree.sections.find((x) => same(x.path));
      if (!s) return { kind: "refused", reason: "That task isn't in the doc any more." };
      const r = await t.start(
        doc,
        text,
        { index: s.index, path: s.path },
        "-",
        agent,
        undefined,
        "build",
      );
      return r.kind === "started" ? { kind: "started", thread: r.thread.id } : r;
    },
    "task:reopen": async ({ path: doc, section }, client) => {
      const folder = h.folderOf(client);
      const t = folder ? h.threadsFor(folder) : null;
      if (!folder || !t || !folder.docs.includes(doc)) return { ok: false };
      const text = await textOf(path.join(folder.path, doc));
      return { ok: text !== null && (await t.reopen(doc, text, section)) };
    },
  };
}
