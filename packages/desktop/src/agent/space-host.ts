import { RUNS_AT_ONCE } from "@anur/core";
import { execFile } from "node:child_process";
import { realpath } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import type { EventName, EventPayload, FolderState, Response } from "../shared/ipc-contract.ts";
import { loadDeviceId } from "../device/device-id.ts";
import { HomeVersions } from "../main/folder/home-versions.ts";
import { lastSavedIn } from "../main/folder/versions.ts";
import {
  FOLDER_CALLS,
  HOST_SPACE_CALLS,
  PLUGIN_CALLS,
  TRACKER_CALLS,
  KEPT_CALLS,
  THREAD_CALLS,
  type FolderCall,
  type KeptCall,
  type PluginCall,
  type TrackerCall,
  type ThreadCall,
} from "../shared/space-calls.ts";
import { guarded, IpcRefused, type Handler } from "../main/ipc.ts";
import { FolderService } from "../main/folder/folder-service.ts";
import { inOrder } from "../main/folder/in-order.ts";
import { readRecent } from "../main/folder/recent.ts";
import { spaceAbove } from "../main/folder/spaces.ts";
import { SpaceRequests } from "../main/folder/space-requests.ts";
import { makeStartFolder } from "../main/folder/new-folder.ts";
import { connectGuard } from "./guard-config.ts";
import { trashTelling } from "../main/folder/system-trash.ts";
import type { AgentHub } from "../main/threads/hub.ts";
import type { AnurSocket } from "../main/threads/anur-socket.ts";
import { Threads } from "../main/threads/threads.ts";
import { threadRequests } from "../main/threads/thread-requests.ts";
import { folderRequests } from "../main/folder/folder-requests.ts";
import { Journal } from "../main/folder/journal.ts";
import { RecoveryStore } from "../main/folder/recovery.ts";
import { askAs } from "../main/plugins/ask-as.ts";
import { FolderPlugins, pluginRequests } from "../main/plugins/folder-plugins.ts";
import { Plugins } from "../main/plugins/plugins.ts";
import { folderTrackers, newIssueFrom, trackerRequests } from "../main/trackers/folder-trackers.ts";
import { PluginSecrets, type Lock } from "../main/plugins/secrets.ts";
import { loginPath } from "./find-claude.ts";
import {
  committedIn,
  decisionRequests,
  type Committed,
} from "../main/threads/decision-requests.ts";
import { taskRequests } from "../main/threads/task-requests.ts";
import { CommittedDecisions, personIn } from "../main/committed-decisions.ts";
import { wireEverywhereInto } from "../main/agents/decisions.ts";
import { personName } from "../main/folder/people.ts";
import { createdBy } from "../main/folder/created-by.ts";
import { baseTables } from "../main/folder/bases.ts";
import {
  AgentChoices,
  ChoicesDue,
  modelsChanged,
  replacesKnown,
} from "../main/threads/agent-choices.ts";
import { namesOf, noteHere } from "../main/folder/storage.ts";
import { voiceTold } from "../shared/voice-ask.ts";
import { actionAsker } from "../main/threads/ask-action.ts";
import { toolsReader } from "./tools-read.ts";
import { runsThreads, type AgentId } from "../shared/agents.ts";
import { FOLDER_DOC, withVirtualDocs } from "../main/threads/system-doc.ts";

/** What a folder's chats run with in Connect: its agent host, in this process, and Anur's tools. */
export type SpaceChats = {
  hub: AgentHub;
  /** The hook program, and this program, which runs it and the tools' server as Node. */
  hookScript: string;
  node: string;
  asNode: Record<string, string>;
  mcp: { socket: AnurSocket; script: string } | null;
};

/**
 * A space's requests answered for Anur Connect's page (Design - Web Spaces §4),
 * over the agent host's stdio, with the Mac app's own code. Only folders the
 * person chose in Connect's own picker open: they are Connect's list of
 * folders opened before, in its data folder, and the page can't add one.
 */

type HostChannel = (typeof HOST_SPACE_CALLS)[number];

/** From Connect: a page's request, a folder its picker chose, or a page gone. */
export type ToSpaceHost =
  | { type: "space-call"; client: number; id: string; channel: string; request: unknown }
  /**
   * The folder Connect's picker chose for a page's `folder:choose`, or, with `make`, the one
   * its New folder panel named for `folder:new`, made here first; null when cancelled.
   */
  | { type: "space-chosen"; client: number; id: string; path: string | null; make?: boolean }
  | { type: "space-close"; client: number }
  /**
   * Where page `client`'s chat runs its agent (Design - Web Spaces): the folder that page
   * has open, still on Connect's list, with the thread's guard built for it.
   */
  | { type: "space-turn"; client: number; id: string; thread: string };

/** To Connect: an answer by the request's `id`, or an event for one page. */
export type FromSpaceHost =
  | { type: "space-reply"; id: string; response: unknown }
  | { type: "space-reply"; id: string; error: string }
  | { type: "space-event"; client: number; event: EventName; payload: unknown };

export const isSpaceMessage = (m: { type: string }): m is ToSpaceHost =>
  m.type === "space-call" ||
  m.type === "space-chosen" ||
  m.type === "space-close" ||
  m.type === "space-turn";

/** Where the Mac app keeps folder locks, so Connect never opens a folder it has open. */
export const macAppLocks = (home = homedir()) =>
  path.join(home, "Library", "Application Support", "Anur Desktop");

export function spaceHost(options: {
  /** Connect's data folder: its list of chosen folders lives here. */
  dataDir: string;
  /** Where folder locks live, shared with the Mac app. */
  lockDir: string;
  /** The person's home, for which folders count as synced. */
  home?: string;
  out: (m: FromSpaceHost) => void;
  /** Chats in the page's folder, as the Mac app's; without, a page's chat requests are refused. */
  chats?: SpaceChats;
  /**
   * Where plugins' secrets are locked: the Keychain in Connect. Without, plugins keep none.
   * `subscribe` hears Anur's backend live, as a tracker hears its issue change (LiveEvents).
   */
  plugins?: {
    lock: Lock;
    subscribe?: (channel: string, onNotice: (notice: unknown) => void) => () => void;
  };
  /** Opens a link on this Mac, as the Claude app for Open in Claude; macOS's `open` unless given. */
  openExternal?: (url: string) => Promise<void>;
}) {
  const { dataDir, out } = options;
  const folders = new FolderService(dataDir, options.home ?? homedir(), options.lockDir);
  // This install's device ID, kept in Connect's folder, as the Mac app keeps its own.
  let device: string | null = null;
  void loadDeviceId(dataDir).then(
    (id) => {
      device = id;
    },
    () => undefined,
  );
  /** Each open folder's section IDs and history, as the Mac app keeps them (18.15.2). */
  const versions = new Map<string, HomeVersions>();
  const versionsFor = (folder: FolderState): HomeVersions | null => {
    if (!device || folder.mode !== "writable") return null;
    let v = versions.get(folder.path);
    if (!v) {
      v = new HomeVersions(folder.path, device, {
        memoryFor: (home) => lastSavedIn(dataDir, home),
      });
      versions.set(folder.path, v);
    }
    return v;
  };
  const space = new SpaceRequests(folders, {
    send: <E extends EventName>(client: number, event: E, payload: EventPayload<E>) => {
      out({ type: "space-event", client, event, payload });
    },
    versionsFor,
    device: () => device,
    // Plugins that follow the page in front hear it change.
    front: (folder, rel) => {
      plugins.pageChanged(folder.path, rel);
    },
    // Anur wrote it, as a link that followed a move: no chat counts it as its own change.
    wrote: (folder, rel, text) => {
      threads.get(folder.path)?.ownWrite(rel, text);
    },
    saved: (folder, request) => {
      // Anur's own save: never flagged as a change made during a chat's turn.
      threads.get(folder.path)?.ownWrite(request.path, request.text);
      // A linked heading's marks or name may have changed: its issue hears in seconds.
      if (request.text.includes("](https://")) trackers.soon(folder.path);
    },
  });

  /** Each open folder's chats, as the Mac app keeps one Threads a folder (main's threadsFor). */
  const threads = new Map<string, Threads>();
  /** The page with this folder open: one at most, as a folder's lock allows. */
  const pageOf = (folder: string) => folders.windowFor(folder);
  const toPage = <E extends EventName>(folder: string, event: E, payload: EventPayload<E>) => {
    const client = pageOf(folder);
    if (client !== null) out({ type: "space-event", client, event, payload });
  };
  /** The agent's actions (`anur_run_action`), run on the page with the folder open, as the Mac's window runs them. */
  const actions = actionAsker();
  /** Each agent's mode, model and effort as its last session left them: a new chat starts on them, as on the Mac. */
  const choices = new AgentChoices(dataDir);
  const choicesDue = new ChoicesDue();
  /** Ask an agent for its choices again, as the Mac app does, and tell the pages what's new. */
  async function readChoices(agent: AgentId, cwd: string): Promise<void> {
    const next = (await options.chats?.hub.choicesWith(agent, cwd, [])) ?? [];
    if (next.length === 0) {
      choicesDue.failed(agent);
      return;
    }
    const known = choices.get(agent);
    if (!replacesKnown(known, next)) return;
    choices.set(agent, next);
    // The asking page too: its folder may have no chat yet.
    for (const at of new Set([cwd, ...threads.keys()]))
      toPage(at, "agent:options", { agent, options: next });
    if (modelsChanged(known, next)) for (const t of threads.values()) t.renewSpare(agent);
  }
  // Each agent's tools as last read in a folder (38.26), as the Mac app keeps them.
  const toolsRead = toolsReader((agent: AgentId, cwd) =>
    options.chats ? options.chats.hub.tools(agent, cwd) : Promise.resolve([]),
  );
  void choices.load();
  options.chats?.hub.onCommands((agent, cwd, commands) => {
    toPage(cwd, "agent:commands", { agent, commands });
  });
  function threadsFor(folder: FolderState): Threads | null {
    const chats = options.chats;
    const ids = versionsFor(folder);
    if (!chats || !device || !ids) return null;
    let t = threads.get(folder.path);
    if (t) return t;
    const at = folder.path;
    t = new Threads({
      folder: at,
      device,
      appSupport: dataDir,
      hub: chats.hub,
      hookScript: chats.hookScript,
      node: chats.node,
      asNode: chats.asNode,
      mcp: chats.mcp,
      namesChats: true,
      // The whole folder's virtual doc too, for a chat about the whole space.
      locate: (rel, text) => withVirtualDocs(ids).locate(rel, text),
      anurDirOf: (doc) => ids.anurDirOf(doc),
      relOf: (doc) => withVirtualDocs(ids).relOf(doc),
      anurDirs: () => ids.anurDirs(),
      // Claude Code: the agent the web offers (Design - Web Spaces).
      defaultAgent: () => "claude-code",
      runAction: (call) =>
        actions.ask((ask) => {
          const client = pageOf(at);
          if (client === null) return false;
          out({ type: "space-event", client, event: "actions:run", payload: ask });
          return true;
        }, call),
      rememberOptions: (agent, options) => {
        if (!replacesKnown(choices.get(agent), options)) return;
        choices.set(agent, options);
        toPage(at, "agent:options", { agent, options });
      },
      knownOptions: (agent) => choices.get(agent),
      // The page's voice mode is switched in Connect's app, out of this host's sight: Anur's
      // actions come up front in every chat, so a chat said aloud never waits to look them up.
      voiceOn: () => true,
      createdBy: () => createdBy(at, null),
      baseTables: (rel, target) => baseTables(folder, rel, target),
      emit: (event) => {
        toPage(at, "thread:event", event);
      },
      previewsChanged: (rel) => {
        toPage(at, "preview:changed", { path: rel });
      },
      draftChanged: (rel, thread, text) => {
        toPage(at, "preview:draft", { path: rel, thread, text });
      },
      marksChanged: (rel, people) => {
        toPage(at, "map:marks-changed", { path: rel });
        if (people) toPage(at, "people:changed", {});
      },
      statusToPage: (rel, section, status, result) => {
        const client = pageOf(at);
        if (client === null || space.shown.get(client) !== rel) return false;
        out({
          type: "space-event",
          client,
          event: "map:set-status",
          payload: { path: rel, section, status, result: result ?? null },
        });
        return true;
      },
      isOpen: (rel) => {
        const client = pageOf(at);
        return client !== null && space.shown.get(client) === rel;
      },
      applied: async (rel, text, section, applied, thread) => {
        const located = await ids.locate(rel, text);
        const i = located ? located.ids.indexOf(section) : -1;
        if (!located || i < 0) return;
        await ids.applied(
          rel,
          section,
          applied,
          located.tree.sections[i]?.path ?? [],
          `p${thread}`,
          thread,
        );
      },
      trash: async (full) => {
        if (!(await trashTelling(full))) throw new Error("It couldn't be moved to the Trash.");
      },
      filesChanged: () => {
        const client = pageOf(at);
        if (client === null) return;
        void folders.refresh(client).then((now) => {
          if (now) out({ type: "space-event", client, event: "folder:changed", payload: now });
        });
      },
      folderState: () => {
        const client = pageOf(at);
        return client === null ? null : folders.current(client);
      },
      committed: committedOf(at),
      // An agent's marks on a linked task reach its tracker in seconds, as the page's do.
      marksWritten: (_rel, text) => {
        if (text.includes("](https://")) trackers.soon(at);
      },
      newIssue: async (rel, text, place) => {
        const made = await trackers.createInHome(
          at,
          place.at(-1) ?? "Task",
          await newIssueFrom(at, { doc: rel, text, path: [...place] }),
        );
        return made.url;
      },
      plugins: folderPlugins.forThreads(at),
      people: async () => ({ me: await personName(at, null), byDevice: await namesOf(at) }),
    });
    threads.set(at, t);
    return t;
  }
  /**
   * Each folder's kept decisions, as the Mac app keeps them (main's storeFor). Those kept for
   * everywhere go into Claude Code's own file, the agent the web runs, and leave the rest alone.
   */
  const stores = new Map<string, Committed>();
  function committedOf(folder: string): Committed {
    let c = stores.get(folder);
    if (c) return c;
    const store = new CommittedDecisions(
      folder,
      device ?? "web",
      personIn,
      undefined,
      undefined,
      undefined,
      (entries) => {
        wireEverywhereInto(entries, ["claude-code"]);
      },
    );
    // Its own decisions, and every home a core plugin names, such as each repo of a system.
    c = committedIn(store, async () => {
      const host = await folderPlugins.hostFor(folder);
      const homes = await Promise.all(
        host.decisionHomes().map((h) => h.homes(folder).catch(() => [] as string[])),
      );
      return homes.flat();
    });
    stores.set(folder, c);
    return c;
  }
  // Notes kept while typing, and unsaved text kept for after a crash, in Connect's data folder.
  const journal = new Journal(dataDir);
  const recovery = new RecoveryStore(dataDir);
  const otherRequests = folderRequests({
    folderOf: (client) => folders.current(client),
    versionsFor,
    device: () => device,
    journal: () => journal,
    recovery: () => recovery,
  });
  /**
   * Plugins, as the Mac app runs them (plugins.ts): those from Anur's feed, installed in
   * Connect's data folder and started for each folder a page opens, and the core ones.
   */
  const openPaths = new Map<number, string>();
  const secrets = options.plugins
    ? new PluginSecrets(path.join(dataDir, "plugin-secrets"), options.plugins.lock)
    : null;
  const plugins = new Plugins({
    dir: path.join(dataDir, "plugins"),
    // Connect's host runs a page's plugins for the web map.
    platform: "web",
    openFolders: () => [...new Set(openPaths.values())],
    person: async (f) => ({
      name: await personName(f, null),
      handle: await personIn(f).catch(() => null),
    }),
    path: loginPath,
    status: (f, plugin, status) => {
      folderPlugins.setStatus(f, plugin, status);
      toPage(f, "plugin:status", { plugin, status });
    },
    panel: (f, plugin, panel) => {
      toPage(f, "plugin:panel", { plugin, panel });
    },
    // Voice is Connect's app's, out of this host's sight: plugins here have none.
    ask: async (f, text, opts) => {
      const client = pageOf(f);
      const folder = client === null ? null : folders.current(client);
      const t = folder ? threadsFor(folder) : null;
      // An agent Connect can't run fails to answer, which the plugin hears as no answer.
      return t
        ? t.askOnce(
            text,
            opts?.timeoutMs,
            true,
            askAs(opts?.pick, () => true),
            {
              ...(opts?.tokens ? { tokens: opts.tokens } : {}),
              ...(opts?.working ? { working: opts.working } : {}),
            },
          )
        : null;
    },
    notify: (f, text, tone) => {
      toPage(f, "plugin:notify", { plugin: "", text, tone });
    },
    filesChanged: (f) => {
      // A pull may bring a teammate's plugin settings too.
      void plugins.reloadFolder(f);
      const client = pageOf(f);
      if (client === null) return;
      void folders.refresh(client).then((now) => {
        if (now) out({ type: "space-event", client, event: "folder:changed", payload: now });
      });
    },
    secret: (plugin) => (secrets ?? noSecrets).of(plugin),
    ...(options.plugins?.subscribe ? { subscribe: options.plugins.subscribe } : {}),
    trackersChanged: (f) => {
      void trackers.sync(f, true);
      toPage(f, "tracker:changed", {});
    },
    // A sign-in page on the web, never anything on this Mac.
    openExternal: async (url) => {
      if (/^https:\/\//.test(url)) await (options.openExternal ?? openOnMac)(url);
    },
  });
  const folderPlugins = new FolderPlugins(() => plugins);
  /** Task trackers, such as Linear, as the Mac app keeps them (folder-trackers.ts). */
  const trackers = folderTrackers({
    plugins: () => plugins,
    folderAt: (f) => {
      const client = pageOf(f);
      return client === null ? null : folders.current(client);
    },
    device: () => device,
    dataDir,
    inOrder: space.mapInOrder,
    wrote: (at, rel, text) => {
      void versionsFor(at)?.saved(rel, text);
      threads.get(at.path)?.ownWrite(rel, text);
    },
    changed: (f) => {
      toPage(f, "tracker:changed", {});
    },
    told: (f, text) => {
      toPage(f, "plugin:notify", { plugin: "", text, tone: "info" });
    },
  });
  const trackerCalls = trackerRequests({
    folderOf: (client) => folders.current(client),
    trackers: () => trackers,
    personName: (folder) => personName(folder.path, null),
    peopleChanged: (client) => {
      out({ type: "space-event", client, event: "people:changed", payload: {} });
    },
  });
  const pluginCalls = pluginRequests({
    folderOf: (client) => folders.current(client),
    folderPlugins,
    plugins: () => plugins,
  });
  /** A page's folder opened or left: its plugins start, or stop once no page has it. */
  function pageFolder(client: number, now: FolderState | null): void {
    const was = openPaths.get(client);
    if (now) openPaths.set(client, now.path);
    else openPaths.delete(client);
    if (was && was !== now?.path && ![...openPaths.values()].includes(was)) {
      void plugins.closeFolder(was).catch(() => undefined);
      trackers.forget(was);
    }
    if (now && now.path !== was && now.mode === "writable" && options.plugins)
      void plugins.startFolder(now.path).catch(() => undefined);
  }
  // Plugins update themselves, a little after Connect starts and every six hours.
  if (options.plugins) {
    const update = () => {
      void plugins.update().catch(() => undefined);
    };
    setTimeout(update, 30_000).unref();
    setInterval(update, 6 * 60 * 60 * 1000).unref();
    // A folder's linked issues are read again every five minutes while a page has it open.
    setInterval(() => {
      for (const f of new Set(openPaths.values())) if (trackers.has(f)) void trackers.sync(f);
    }, 5 * 60_000).unref();
  }
  const keptRequests = {
    ...decisionRequests({
      folderOf: (client) => folders.current(client),
      threadsFor,
      committed: (folder) => (device ? committedOf(folder.path) : null),
      personName: (folder) => personName(folder.path, null),
    }),
    ...taskRequests({
      folderOf: (client) => folders.current(client),
      threadsFor,
      versionsFor,
      device: () => device,
    }),
  };
  const chatRequests = threadRequests({
    folderOf: (client) => folders.current(client),
    threadsFor,
    versionsFor,
    // Runs at once across this Connect's pages and folders (Design - Several Plans); Connect
    // has no setting for it, so the Mac app's default.
    runs: {
      allowed: () => RUNS_AT_ONCE,
      running: () => [...threads.values()].reduce((n, t) => n + t.runningBuilds(), 0),
    },
    // A doc in the folder, or the whole space; the system map isn't on the web.
    threadable: (folder, rel) => folder.docs.includes(rel) || rel === FOLDER_DOC,
    permission: (request, option) => {
      options.chats?.hub.send({ type: "permission", request, option });
    },
    told: voiceTold(),
    // Connect runs on the Mac, so the Claude app opens here, as from the Mac app.
    openExternal: (url) => (options.openExternal ?? openOnMac)(url),
    folderChanged: async (client) => {
      const now = await folders.refresh(client);
      if (now) out({ type: "space-event", client, event: "folder:changed", payload: now });
    },
    replaceDoc: (client, page) => {
      out({ type: "space-event", client, event: "doc:replace", payload: page });
    },
  });

  /** A folder only when the person chose it in Connect: on its list, by real path. */
  async function chosen(asked: string): Promise<string | null> {
    const real = await realpath(asked).catch(() => null);
    if (!real) return null;
    const list = await readRecent(dataDir).catch(() => []);
    const reals = await Promise.all(list.map((p) => realpath(p).catch(() => p)));
    return reals.includes(real) ? real : null;
  }

  /**
   * Open `real` for a page, never a wider folder: a folder inside another space
   * would open that space, which the person didn't choose.
   */
  async function open(client: number, real: string) {
    const above = await spaceAbove(real);
    if (above && above !== real)
      return {
        kind: "refused" as const,
        reason: `${path.basename(real)} is part of the ${path.basename(above)} space. Choose ${path.basename(above)} to open it.`,
      };
    space.close(client);
    const r = await folders.open(client, real);
    if (r.kind === "opened") {
      space.watchFolder(client, r.folder);
      pageFolder(client, r.folder);
      // The person is noted in the folder as the Mac app notes them, so My tasks knows "me".
      if (device && r.folder.mode === "writable") {
        const at = r.folder.path;
        const me = device;
        void personName(at, null)
          .then(async (name) => {
            await noteHere(at, me, name, await personIn(at).catch(() => null));
            out({ type: "space-event", client, event: "people:changed", payload: {} });
          })
          .catch(() => undefined);
      }
      out({ type: "space-event", client, event: "folder:changed", payload: r.folder });
    }
    return r;
  }

  const handlers: {
    [
      C in Exclude<HostChannel, ThreadCall | KeptCall | FolderCall | PluginCall | TrackerCall>
    ]: Handler<C>;
  } = {
    "folder:current": (req, { webContentsId }) =>
      space.handlers["folder:current"](req, webContentsId),
    "doc:open": (req, { webContentsId }) => space.handlers["doc:open"](req, webContentsId),
    "doc:read": (req, { webContentsId }) => space.handlers["doc:read"](req, webContentsId),
    "doc:shown": (req, { webContentsId }) => space.handlers["doc:shown"](req, webContentsId),
    "doc:kept": (req, { webContentsId }) => space.handlers["doc:kept"](req, webContentsId),
    "doc:save": (req, { webContentsId }) => space.handlers["doc:save"](req, webContentsId),
    "doc:create": (req, { webContentsId }) => space.handlers["doc:create"](req, webContentsId),
    "folder:create": (req, { webContentsId }) =>
      space.handlers["folder:create"](req, webContentsId),
    "file:move": (req, { webContentsId }) => space.handlers["file:move"](req, webContentsId),
    "file:duplicate": (req, { webContentsId }) =>
      space.handlers["file:duplicate"](req, webContentsId),
    "file:trash": (req, { webContentsId }) => space.handlers["file:trash"](req, webContentsId),
    "file:restore": (req, { webContentsId }) => space.handlers["file:restore"](req, webContentsId),
    "link:text": (req, { webContentsId }) => space.handlers["link:text"](req, webContentsId),
    "map:read": (req, { webContentsId }) => space.handlers["map:read"](req, webContentsId),
    "map:mark": (req, { webContentsId }) => space.handlers["map:mark"](req, webContentsId),
    "map:save": (req, { webContentsId }) => space.handlers["map:save"](req, webContentsId),
    "map:ink": (req, { webContentsId }) => space.handlers["map:ink"](req, webContentsId),
    "links:update": (req, { webContentsId }) => space.handlers["links:update"](req, webContentsId),
    "map:ink-change": (req, { webContentsId }) =>
      space.handlers["map:ink-change"](req, webContentsId),
    "table:widths": (req, { webContentsId }) => space.handlers["table:widths"](req, webContentsId),
    "table:set-widths": (req, { webContentsId }) =>
      space.handlers["table:set-widths"](req, webContentsId),
    "actions:done": ({ id, ok, says }) => {
      actions.done(id, { ok, says });
      return {};
    },
    // A new chat's choices, as the Mac app answers them: those its agent's last session left.
    "agent:options": ({ agent }, { webContentsId }) => {
      const known = choices.get(agent);
      const folder = folders.current(webContentsId);
      // None known yet: the page reads the first ones itself (web/src/bridge.ts).
      if (folder && options.chats && known.length > 0 && runsThreads(agent))
        if (choicesDue.take(agent, known)) void readChoices(agent, folder.path);
      return { options: known };
    },
    "agent:commands": async ({ agent }, { webContentsId }) => {
      const folder = folders.current(webContentsId);
      const hub = options.chats?.hub;
      if (!folder || !hub || !runsThreads(agent)) return { commands: [] };
      return {
        commands: hub.commands(agent, folder.path) ?? (await hub.readCommands(agent, folder.path)),
      };
    },
    // The agent's tools for a plan's check before start (38.26), read in the page's folder.
    "agent:tools": async ({ agent, fresh }, { webContentsId }) => {
      const folder = folders.current(webContentsId);
      if (!folder || !options.chats || !runsThreads(agent)) return { tools: [] };
      return { tools: await toolsRead(agent, folder.path, !!fresh) };
    },
    "spaces:list": () => space.list(dataDir),
    "spaces:peek": ({ path: at }) => space.peek(dataDir, at),
    "spaces:forget": ({ path: at }) => space.forget(dataDir, at),
    "spaces:open": async ({ path: at }, { webContentsId }) => {
      const real = await chosen(at);
      if (!real) return { error: "Choose this folder in Anur Connect first." };
      if (folders.current(webContentsId)?.path === real) return { error: null };
      const r = await open(webContentsId, real);
      if (r.kind === "elsewhere") return { error: "It's open in another tab." };
      if (r.kind === "refused") return { error: r.reason };
      return { error: r.kind === "opened" ? null : "It couldn't be opened." };
    },
  };
  // A chat's requests, by the page's folder, with the Mac app's own handlers.
  const all = {
    ...handlers,
    ...Object.fromEntries(
      THREAD_CALLS.map((c) => [
        c,
        (req: never, { webContentsId }: { webContentsId: number }) =>
          (chatRequests[c] as (r: never, client: number) => unknown)(req, webContentsId),
      ]),
    ),
    ...Object.fromEntries(
      FOLDER_CALLS.map((c) => [
        c,
        (req: never, { webContentsId }: { webContentsId: number }) =>
          (otherRequests[c] as (r: never, client: number) => unknown)(req, webContentsId),
      ]),
    ),
    ...Object.fromEntries(
      TRACKER_CALLS.map((c) => [
        c,
        (req: never, { webContentsId }: { webContentsId: number }) =>
          (trackerCalls[c] as (r: never, client: number) => unknown)(req, webContentsId),
      ]),
    ),
    ...Object.fromEntries(
      PLUGIN_CALLS.map((c) => [
        c,
        (req: never, { webContentsId }: { webContentsId: number }) =>
          (pluginCalls[c] as (r: never, client: number) => unknown)(req, webContentsId),
      ]),
    ),
    ...Object.fromEntries(
      KEPT_CALLS.map((c) => [
        c,
        (req: never, { webContentsId }: { webContentsId: number }) =>
          (keptRequests[c] as (r: never, client: number) => unknown)(req, webContentsId),
      ]),
    ),
  } as { [C in HostChannel]: Handler<C> };
  const served = new Map(
    HOST_SPACE_CALLS.map((c) => [
      c,
      guarded(c, all[c] as Handler<typeof c>, () => true) as (
        sender: { webContentsId: number; frameUrl: string | null },
        raw: unknown,
      ) => Promise<unknown>,
    ]),
  );

  const queue = inOrder();
  /** One page's messages run in the order it sent them, as a page awaits each in turn. */
  function handle(m: ToSpaceHost): Promise<void> {
    return queue(String(m.client), () => run(m));
  }

  async function run(m: ToSpaceHost): Promise<void> {
    if (m.type === "space-close") {
      space.close(m.client);
      await folders.close(m.client);
      pageFolder(m.client, null);
      return;
    }
    if (m.type === "space-turn") {
      out({ type: "space-reply", id: m.id, response: await turnIn(m.client, m.thread) });
      return;
    }
    if (m.type === "space-chosen") {
      // A new space: the folder is made as the Mac app makes it (new-folder.ts), then opens.
      if (m.make && m.path !== null) {
        const made = await makeStartFolder(m.path);
        if (made.kind === "failed") {
          out({
            type: "space-reply",
            id: m.id,
            response: { kind: "refused", reason: made.reason },
          });
          return;
        }
      }
      const response = await choose(m.client, m.path);
      out({ type: "space-reply", id: m.id, response });
      return;
    }
    const serve = served.get(m.channel as HostChannel);
    if (!serve) {
      out({ type: "space-reply", id: m.id, error: `Anur Connect doesn't answer ${m.channel}.` });
      return;
    }
    try {
      const response = await serve({ webContentsId: m.client, frameUrl: null }, m.request);
      out({ type: "space-reply", id: m.id, response });
    } catch (e) {
      const error = e instanceof IpcRefused ? e.message : `${m.channel} failed: ${String(e)}`;
      out({ type: "space-reply", id: m.id, error });
    }
  }

  /**
   * A chat's folder: the one its page has open, so held by this page's lock and never the
   * Mac app's, and still on the list. Never a path the page names.
   */
  async function turnIn(client: number, thread: string) {
    const open = folders.current(client);
    if (!open || (await chosen(open.path)) !== open.path)
      return { error: "Open this doc's folder in Anur Connect first." };
    if (!/^[A-Za-z0-9._-]{1,128}$/.test(thread)) return { error: "That isn't a thread." };
    return { folder: open.path, ...(await connectGuard({ folder: open.path, thread, dataDir })) };
  }

  /** A folder Connect's picker chose: it joins the list as it opens, as `folder:choose` answers. */
  async function choose(client: number, picked: string | null): Promise<Response<"folder:choose">> {
    if (picked === null) return { kind: "cancelled" };
    const real = await realpath(picked).catch(() => null);
    if (!real) return { kind: "refused", reason: `${picked} can't be read.` };
    const r = await open(client, real);
    if (r.kind === "opened") return { kind: "opened", folder: r.folder };
    if (r.kind === "elsewhere") return { kind: "elsewhere" };
    if (r.kind === "cancelled") return { kind: "cancelled" };
    return r;
  }

  return {
    handle,
    /** Connect is going: every page's folder lock is let go. */
    async stopAll(): Promise<void> {
      space.stopAll();
      // Plugins finish what they're doing, as when the Mac app quits.
      await plugins.quitAll(3000).catch(() => undefined);
      // Each doc's typing session ends, so its history keeps it as one version.
      await Promise.all([...versions.values()].map((v) => v.endAll())).catch(() => undefined);
      await folders.closeAll();
      await choices.saved();
    },
  };
}

export type SpaceHost = ReturnType<typeof spaceHost>;

/** A link opened by macOS, in the app that handles it. */
function openOnMac(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile("/usr/bin/open", [url], (e) => {
      if (e) reject(new Error(`macOS couldn't open the link: ${e.message}`));
      else resolve();
    });
  });
}

/** Where Connect keeps no plugin secrets: a plugin asking finds none, and can't keep one. */
const noSecrets = {
  of: () => ({
    get: () => Promise.resolve(null),
    set: () => Promise.reject(new Error("Plugins' secrets aren't kept here.")),
    clear: () => Promise.resolve(),
  }),
};
