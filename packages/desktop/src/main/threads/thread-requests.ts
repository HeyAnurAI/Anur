import { PreviewPart } from "@anur/core";
import type { EventPayload, FolderState, Request, Response } from "../../shared/ipc-contract.ts";
import type { ThreadCall } from "../../shared/space-calls.ts";
import { voiceMessage, type voiceTold } from "../../shared/voice-ask.ts";
import { openDoc } from "../folder/open-doc.ts";
import { claudeAppLink, sessionTitle } from "../claude-app-link.ts";
import type { HomeVersions } from "../folder/home-versions.ts";
import type { Threads } from "./threads.ts";

/**
 * A chat's requests, answered for the folder a window has open: the Mac app's main
 * and Anur Connect's host (Design - Web Spaces) both serve these, with the same code.
 */

export type ThreadHandlers = {
  [C in ThreadCall]: (request: Request<C>, client: number) => Response<C> | Promise<Response<C>>;
};

export type ThreadHooks = {
  /** The folder the window `client` has open. */
  folderOf: (client: number) => FolderState | null;
  threadsFor: (folder: FolderState) => Threads | null;
  versionsFor: (folder: FolderState) => HomeVersions | null;
  /** Whether chats may run on this path in the folder. */
  threadable: (folder: FolderState, rel: string) => boolean;
  /** The person answered an agent's permission ask. */
  permission: (request: string, option: string | null) => void;
  /** What each voice chat was told already, so the next turn says only what changed. */
  told: ReturnType<typeof voiceTold>;
  /** Files came back or went with an Undo: the window's folder is read again and shown. */
  folderChanged: (client: number) => Promise<void>;
  /** Open a link in the app that handles it, as the Claude app for `claude://`. */
  openExternal: (url: string) => Promise<void>;
  /** The open doc, put back by an Undo through its page, so ⌘Z covers the Undo too. */
  replaceDoc: (client: number, page: EventPayload<"doc:replace">) => void;
  /**
   * Runs at once across this host (Design - Several Plans): how many may run, and how many
   * Execute chats run now, in every folder. A plan's step past them waits.
   */
  runs?: { allowed: () => number; running: () => number };
};

const NO_CHATS = "Chats need a doc in a folder Anur can write to.";

export function threadRequests(h: ThreadHooks): ThreadHandlers {
  /** Plan steps asked to start and not yet running, counted against the cap meanwhile. */
  let starting = 0;
  const threadsOf = (client: number) => {
    const folder = h.folderOf(client);
    return { folder, t: folder ? h.threadsFor(folder) : null };
  };
  return {
    "thread:list": async ({ path: doc, text }, client) => {
      const { t } = threadsOf(client);
      return { threads: t ? await t.list(doc, text) : [] };
    },
    "runs:free": () => ({
      free: h.runs ? Math.max(0, h.runs.allowed() - h.runs.running() - starting) : 1,
    }),
    "thread:recent": async ({ all }, client) => {
      const { t } = threadsOf(client);
      return {
        threads: t ? await (all ? t.recent(Number.POSITIVE_INFINITY, true) : t.recent()) : [],
      };
    },
    "thread:start": async (
      {
        path: doc,
        text,
        section,
        message,
        agent,
        options,
        purpose,
        branch,
        files,
        fromAction,
        asked,
        plan,
        earlier,
        voice: byVoice,
        page: onPage,
        seen,
        style,
        private: privately,
        privateLocked,
        about,
        capped,
        command,
      },
      client,
    ) => {
      const { folder, t } = threadsOf(client);
      if (!folder || !t || !h.threadable(folder, doc)) return { kind: "refused", reason: NO_CHATS };
      // A plan's step waits while every run is in use, in any folder or window.
      if (capped && h.runs && h.runs.running() + starting >= h.runs.allowed())
        return { kind: "waits" };
      if (capped) starting++;
      const r = await t
        .start(
          doc,
          text,
          section,
          message,
          agent,
          options,
          purpose,
          branch,
          files ?? [],
          undefined,
          asked ?? false,
          plan ?? false,
          earlier ?? [],
          byVoice ? { seen: seen ?? "", style, page: onPage ?? false } : false,
          privateLocked ? "locked" : (privately ?? false),
          about,
          command,
        )
        .finally(() => {
          if (capped) starting--;
        });
      if (byVoice && r.kind === "started") h.told.started(r.thread.id, seen ?? "");
      // A proposed action run from the map: its box points at the Build now.
      if (fromAction && r.kind === "started")
        await t.actionRun(doc, text, fromAction.thread, fromAction.action, r.thread.id);
      return r;
    },
    "thread:send": async (
      {
        thread,
        path: doc,
        text,
        message,
        files,
        voice: byVoice,
        page: onPage,
        agent,
        options,
        seen,
        runs,
        style,
        command,
      },
      client,
    ) => {
      const { folder, t } = threadsOf(client);
      if (!folder || !t || !h.threadable(folder, doc)) return { kind: "refused", reason: NO_CHATS };
      // Sent with no page in front (a queued message): the doc as saved, which the page saved first.
      const saved = text === undefined ? await openDoc(folder, doc) : null;
      if (saved && saved.kind !== "doc") return { kind: "refused", reason: saved.reason };
      const docNow = saved?.text ?? text ?? "";
      if (files?.length) await t.attach(doc, docNow, thread, files);
      if (byVoice && agent) t.voiceTakes(thread, agent, options ?? []);
      // Said aloud: the agent is reminded its answer is heard, and the chat shows only the words said.
      return byVoice
        ? t.send(
            thread,
            doc,
            docNow,
            voiceMessage(
              message,
              h.told.newly(thread, "seen", seen),
              h.told.newly(thread, "runs", runs),
              style,
              onPage ?? false,
            ),
            undefined,
            undefined,
            message,
            false,
          )
        : t.send(thread, doc, docNow, message, undefined, undefined, undefined, command);
    },
    "thread:open-in-claude": async ({ thread }, client) => {
      const { t } = threadsOf(client);
      const at = t ? await t.claudeSession(thread) : null;
      if (!at) return { ok: false };
      // Found in the app's /resume list by its title: the list doesn't search session IDs.
      const title = at.session ? await sessionTitle(at.session, at.cwd).catch(() => null) : null;
      await h.openExternal(claudeAppLink(at.cwd, at.session, title));
      return { ok: true };
    },
    "thread:stop": ({ thread }, client) => {
      threadsOf(client).t?.stop(thread);
      return {};
    },
    "thread:step-status": async ({ path: rel, text, section, status, result }, client) => {
      await threadsOf(client).t?.stepStatus(rel, text, section, status, result);
      return {};
    },
    "thread:permission": ({ request, option }, client) => {
      h.permission(request, option);
      threadsOf(client).t?.answered(request);
      return {};
    },
    "thread:agent": ({ thread, agent }, client) => {
      threadsOf(client).t?.setAgent(thread, agent);
      return {};
    },
    "thread:option": ({ thread, id, value }, client) => {
      threadsOf(client).t?.setOption(thread, id, value);
      return {};
    },
    "thread:rename": async ({ thread, path: rel, text, title }, client) => {
      const { t } = threadsOf(client);
      return { ok: t ? await t.rename(rel, text, thread, title) : false };
    },
    "thread:close": async ({ thread, path: rel, text, closed }, client) => {
      const { t } = threadsOf(client);
      return { ok: t ? await t.setClosed(rel, text, thread, closed) : false };
    },
    "thread:private": async ({ thread, path: rel, text, private: on }, client) => {
      const { t } = threadsOf(client);
      return t
        ? t.setPrivate(rel, text, thread, on)
        : { kind: "refused", reason: "No folder is open." };
    },
    "thread:delete": async ({ thread }, client) => {
      const { t } = threadsOf(client);
      return t ? t.deleteThread(thread) : { kind: "refused", reason: "No folder is open." };
    },
    "thread:lands": ({ threads }, client) => ({
      lands: threadsOf(client).t?.landing(threads) ?? [],
    }),
    "thread:skip-option": async ({ thread, path: rel, text, option, skip }, client) => {
      const { folder, t } = threadsOf(client);
      if (!folder || !t || !h.threadable(folder, rel)) return { ok: false };
      return { ok: await t.skipOption(rel, text, thread, option, skip) };
    },
    "thread:explore-option": async (
      { thread, path: rel, text, option, ask, agent, options, files },
      client,
    ) => {
      const { folder, t } = threadsOf(client);
      if (!folder || !t || !h.threadable(folder, rel)) return { kind: "refused", reason: NO_CHATS };
      return t.exploreOption(rel, text, thread, option, ask, { agent, options, files });
    },
    "thread:unuse-option": async ({ thread, path: rel, text, option }, client) => {
      const { t } = threadsOf(client);
      return { ok: t ? await t.unuseOption(rel, text, thread, option) : false };
    },
    "thread:use-option": async ({ thread, path: rel, text, option, how }, client) => {
      const { t } = threadsOf(client);
      if (!t) return { ok: false };
      return { ok: await t.useOption(rel, text, thread, option, how) };
    },
    "thread:page-back": async ({ thread, id }, client) => {
      const { t } = threadsOf(client);
      if (!t) return { kind: "refused", reason: "No folder is open." };
      const r = await t.pageBack(thread, id);
      if (r.kind === "back") await h.folderChanged(client);
      return r;
    },
    "thread:undo-created": async ({ thread, id }, client) => {
      const { t } = threadsOf(client);
      if (!t) return { kind: "refused", reason: "No folder is open." };
      const r = await t.undoCreated(thread, id);
      if (r.kind === "undone") await h.folderChanged(client);
      return r;
    },
    "thread:use-all": async ({ thread, open }, client) => {
      const { t } = threadsOf(client);
      if (!t) return { used: 0, kept: [] };
      return t.useAll(thread, open);
    },
    "thread:undo-all": async ({ thread, id, open }, client) => {
      const { folder, t } = threadsOf(client);
      if (!folder || !t) return { kind: "refused", reason: "No folder is open." };
      const r = await t.undoAll(thread, id, open);
      if (r.kind === "refused") return r;
      if (r.page) h.replaceDoc(client, r.page);
      return { kind: "undone", left: r.left };
    },
    "thread:auto-undo": async ({ thread, id }, client) => {
      const { t } = threadsOf(client);
      return t ? t.autoUndoFor(thread, id) : { kind: "refused", reason: "No folder is open." };
    },
    "thread:auto-taken-back": async ({ thread, doc, sections }, client) => {
      await threadsOf(client).t?.noteTakenBack(thread, doc, sections);
      return {};
    },
    "thread:auto-used": async ({ thread, path: rel, text, section }, client) => {
      await threadsOf(client).t?.noteAutoUsed(rel, text, thread, section);
      return {};
    },
    "thread:note": async ({ thread, path: doc, text, said, did }, client) => {
      const { t } = threadsOf(client);
      return { thread: t ? await t.note(doc, text, thread, said, did).catch(() => null) : null };
    },
    "preview:list": async ({ path: doc, text }, client) => {
      const { t } = threadsOf(client);
      return { previews: t ? await t.listPreviews(doc, text) : [] };
    },
    "preview:update": async ({ path: doc, text, thread, parts }, client) => {
      const { folder, t } = threadsOf(client);
      if (t && folder?.docs.includes(doc))
        await t.updatePreview(doc, text, thread, PreviewPart.array().parse(parts));
      return {};
    },
    "preview:unsaved": async ({ path: doc, text, proposed }, client) => {
      const { folder, t } = threadsOf(client);
      if (!folder || !t || !folder.docs.includes(doc)) return { ok: false };
      return { ok: await t.keepUnsaved(doc, text, proposed) };
    },
    "preview:apply": async ({ path: doc, text, thread, section, applied }, client) => {
      const folder = h.folderOf(client);
      const ids = folder ? h.versionsFor(folder) : null;
      if (!folder || !ids || !folder.docs.includes(doc))
        return { kind: "refused", reason: "This folder is read-only." };
      const at = await ids.locate(doc, text);
      const i = at ? at.ids.indexOf(section as never) : -1;
      if (!at || i < 0) return { kind: "refused", reason: "That section is gone." };
      await ids.applied(
        doc,
        at.ids[i] as never,
        applied,
        at.tree.sections[i]?.path ?? [],
        `p${thread}`,
        thread,
      );
      return { kind: "ok" };
    },
  };
}
