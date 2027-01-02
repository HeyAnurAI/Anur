/**
 * The web's `window.anur`: the map and the components it shares ask this
 * instead of the desktop's main process.
 */
import type { SessionOption } from "../../desktop/src/shared/ipc-contract.ts";
import { isAgentId } from "../../desktop/src/shared/agents.ts";
import { agentRows, defaultAgentOf } from "./agents-list.ts";
import { FILE } from "./agent-changes.ts";
import { SPACE_CALLS } from "../../desktop/src/shared/space-calls.ts";
import type { AnurBridge } from "./shared.ts";
import { readyAgent, type Link } from "./connection.ts";
import { popupMenu } from "./menu.ts";
import type { MenuEntry, UpdateState } from "../../desktop/src/shared/ipc-contract.ts";
import type { Reports } from "@anur/services";
import { recentLog } from "./recent-log.ts";
import { setShareUsage, shareUsage } from "./usage.ts";
import { latestEvery } from "./latest-every.ts";
import { listenForChatSteps } from "../../desktop/src/renderer/src/editor/chat-undo.ts";
import type { Session } from "./session.ts";
import type { Analytics, UsageEventName } from "@anur/services";
import { pngBlob } from "./png-blob.ts";
import { watchRelease } from "./connect-release.ts";
import { planStore, type PlanLocks } from "./plan-store.ts";

type Call = (request: never) => unknown;
declare const __ANUR_WEB_VERSION__: string | undefined;

/** Print a page of HTML from a frame nobody sees; the browser's dialog saves it as a PDF. */
function printPage(html: string): boolean {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;visibility:hidden";
  // Loaded, pictures and all, before the dialog shows the pages.
  frame.addEventListener(
    "load",
    () => {
      const w = frame.contentWindow;
      if (!w) return;
      w.focus();
      w.print();
      // The dialog holds the frame until it's closed; then it goes.
      setTimeout(() => {
        frame.remove();
      }, 1000);
    },
    { once: true },
  );
  frame.srcdoc = html;
  document.body.append(frame);
  return true;
}

/**
 * Voice mode's state as Anur Connect says it; off and missing without one that can. Connect
 * from @heyanurai/voice 0.2.0 puts the parts under `parts`, an older one at the top.
 */
function voiceNow(got: unknown) {
  type Parts = Partial<Record<"hear" | "speak" | "turn" | "hearTurn", string>>;
  const g = (got ?? {}) as Parts & { parts?: Parts; on?: unknown; progress?: unknown };
  const part = (p: string | undefined) => (p === "ready" || p === "getting" ? p : "none");
  return {
    hear: part(g.parts?.hear ?? g.hear),
    speak: part(g.parts?.speak ?? g.speak),
    turn: part(g.parts?.hearTurn ?? g.turn),
    on: g.on === true,
    progress: typeof g.progress === "number" ? g.progress : null,
  };
}

/**
 * Anur Connect's own update, as the Mac app's update pill reads Anur's (UpdatePill.tsx):
 * a newer Connect it can install, then each step of installing it (34.2).
 */
export function connectUpdate(link: Link): UpdateState {
  const as = (v: string | undefined) => `Connect ${v ?? ""}`.trim();
  if (link.kind === "updating") {
    const version = as(link.version);
    if (link.phase === "checking") return { kind: "checking" };
    if (link.phase === "downloading") return { kind: "downloading", version, percent: 0 };
    if (link.phase === "waiting") return { kind: "confirming", version };
    return { kind: "restarting", version };
  }
  if (link.kind === "on" && link.newer && link.updates)
    return { kind: "available", version: as(link.newer) };
  return { kind: "idle", checkedAt: null };
}

/** Requests the web map answers for its own map, which only the Mac interface sends to Connect. */
export const WEB_OWN: ReadonlySet<string> = new Set(["map:read", "map:mark", "map:save"]);

/** How often a changed thread goes to the page as a whole view, at most. */
const VIEWS_MS = 100;

export function installBridge(
  session: Session,
  usage: Pick<Analytics, "track"> & { reports: Reports },
) {
  const none = () => ({ ok: false });
  const ON_MAC = "That works in Anur for Mac.";
  const TOUR_DONE = "anur.tour.done";
  const failed = { kind: "failed", reason: "The web map can't do that yet." };
  // The link with the newest Connect release on it, read from the feed, for the update pill.
  const withLatest = watchRelease(
    { get: () => session.get().link, subscribe: session.subscribe },
    () => {
      updateMoved();
    },
  );
  /** A copied picture's bytes, base64, as the Mac app sends them. */
  const toBase64 = async (blob: Blob) => {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let out = "";
    for (let i = 0; i < bytes.length; i += 0x8000)
      out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(out);
  };
  const ready = () => {
    const { link } = session.get();
    return readyAgent(link) !== null;
  };
  const settings = () => ({
    commitAnur: null,
    defaultAgent: defaultAgentOf(session.get().link),
    autoApply: true,
    shareUsage: shareUsage(),
    name: "",
    // The web map's links open in the browser it's in: Anur's own tabs are the Mac app's.
    openLinksIn: "browser" as const,
  });
  /** Actions Connect handed the page for a folder's chat, waiting on the page's answer. */
  const fromConnect = new Set<string>();
  /** Each agent's choices as its last chat left them, from Connect: what a new chat starts on. */
  const remembered = new Map<string, SessionOption[]>();
  // Each doc's plan, kept in this browser (38.8).
  const plans = planStore(
    window.localStorage,
    // Not on an insecure page (http on another host) or an older browser.
    (navigator as { locks?: PlanLocks }).locks ?? null,
  );
  const calls: Record<string, Call> = {
    "plan:load": async ({ path }: { path: string }) => ({ plan: await plans.load(path) }),
    "plan:save": async ({ path, plan }: { path: string; plan: string | null }) => {
      await plans.save(path, plan);
      return {};
    },
    // A notification's click (38.24): the tab in front, as far as a page can.
    "window:front": () => {
      window.focus();
      return Promise.resolve({});
    },
    "usage:track": ({ name, props }: { name: UsageEventName; props?: Record<string, unknown> }) => {
      usage.track(name, (props ?? {}) as never);
      return {};
    },
    "map:read": () => session.store.read(),
    "map:save": ({ positions }: { positions: Parameters<Session["store"]["place"]>[0] }) => {
      session.store.place(positions);
      return { ok: true };
    },
    "map:mark": (r: {
      section: string;
      status?: Parameters<Session["store"]["mark"]>[1]["status"];
      owner?: string | null;
      priority?: Parameters<Session["store"]["mark"]>[1]["priority"];
      due?: string | null;
      color?: Parameters<Session["store"]["mark"]>[1]["color"];
      together?: "on" | null;
      ask?: "on" | null;
    }) => {
      session.store.mark(r.section, {
        ...(r.status !== undefined ? { status: r.status } : {}),
        ...(r.owner !== undefined ? { owner: r.owner } : {}),
        ...(r.priority !== undefined ? { priority: r.priority } : {}),
        ...(r.due !== undefined ? { due: r.due } : {}),
        ...(r.color !== undefined ? { color: r.color } : {}),
        ...(r.together !== undefined ? { together: r.together } : {}),
        ...(r.ask !== undefined ? { ask: r.ask } : {}),
      });
      return { ok: true };
    },
    "people:list": () => ({ people: session.store.people() }),
    "people:set": ({
      key,
      icon,
    }: {
      key: string;
      icon: Parameters<Session["store"]["setPerson"]>[1];
    }) => {
      session.store.setPerson(key.trim(), icon);
      queueMicrotask(() => {
        emit("people:changed", {});
      });
      return { ok: true };
    },
    "map:ink": () => ({ strokes: session.store.ink() }),
    "map:ink-change": (r: { add: Parameters<Session["store"]["draw"]>[0]; erase: string[] }) => {
      session.store.draw(r.add, r.erase);
      return { ok: true };
    },
    // The desktop's side chat, served here (32.3): the same requests, the same views.
    // What the Mac keeps on disk, which the web map has none of: answered as nothing, and hidden.
    "inputs:list": () => ({ inputs: [] }),
    "inputs:remove": () => ({ ok: false }),
    "inputs:pick-files": () => ({ files: [] }),
    "inputs:paste-image": () => failed,
    "inputs:picture": () => failed,
    "links:of": () => ({ out: [], into: [] }),
    "history:list": () => ({ entries: [] }),
    // The agent's edits land, or wait as options: nothing previews.
    "features:get": () => ({ links: false, history: false, actions: true }),
    // Linear signs in and syncs on the Mac: here a linked task shows its number and opens it.
    // The agents Anur Connect can run on this Mac, each switched on or off there (34.5).
    "agents:list": () => ({ agents: agentRows(session.get().link) }),
    // On the web, agents are switched on and off in Anur Connect's own menu.
    "agents:set": () => ({
      agents: agentRows(session.get().link),
      error: "On the web, switch agents on in Anur Connect's menu.",
    }),
    // The tour's tips, once seen, aren't shown again in this browser.
    "tour:status": () => ({ show: window.localStorage.getItem(TOUR_DONE) !== "1" }),
    "tour:done": () => {
      window.localStorage.setItem(TOUR_DONE, "1");
      return { ok: true };
    },
    // Printed by the browser itself, as the Mac app's Print shows macOS's.
    "app:print-preview": () => {
      window.print();
      return { kind: "shown" as const };
    },
    // The Mac app's own: What's new after its updates, its dev build, the app that opens
    // Markdown files, a folder opening on launch. The web answers as the Mac does with none.
    "app:whats-new": () => null,
    "app:dev-version": () => null,
    "app:theme": () => null,
    "folder:opening": () => ({ name: null }),
    "opener:status": () => ({ can: false, isAnur: false, current: null, dismissed: true }),
    "opener:act": none,
    // Sessions live in Connect's agent host; the Mac app's limit isn't on the web.
    "agent:sessions": () => ({ live: 0, limit: 8, memoryMb: null }),
    "agent:set-session-limit": () => ({ live: 0, limit: 8, memoryMb: null }),
    // Files from Finder's clipboard and the Mac app's Edit menu: a page can't reach them.
    "clipboard:read-files": () => ({ paths: [] }),
    "clipboard:write-files": none,
    "edit:paste": none,
    // Reports of Claude Code's terminal tasks come with Anur for Mac's task hooks.
    "tasks:list": () => ({ reports: [] }),
    "tasks:get": () => ({ report: null }),
    "tasks:against": none,
    // Files dropped from Finder, and a doc's attachments: by path, which a page doesn't have.
    "file:import": () => ({ kind: "failed" as const, reason: ON_MAC }),
    "file:incoming": () => ({ kind: "failed" as const, reason: ON_MAC }),
    "attachment:trash": none,
    // Anur's own browser, and the pages in a folder it shows: the web is a browser already.
    "page:open": () => ({ kind: "failed" as const, reason: ON_MAC }),
    "page:place": () => ({}),
    "web:pages": () => ({}),
    "web:sites": () => ({ sites: [] }),
    "web:history": () => ({ pages: [] }),
    "web:history-clear": () => ({}),
    // Past chats in Claude Code on this Mac, to bring in.
    "pastchats:list": () => ({ chats: [] }),
    // The system map isn't on the web.
    "system:sections": () => ({ kind: "off" as const }),
    "system:repoDirs": () => ({ repos: [] }),
    // Voice mode, heard and said by Anur Connect with the Mac app's own models.
    "voice:status": async () => voiceNow(await session.voice("status", {})),
    "voice:set": async ({ on }: { on: boolean }) => voiceNow(await session.voice("set", { on })),
    "voice:warm": async () => {
      await session.voice("warm", {});
      return {};
    },
    "voice:hear": async (r: { pcm: string; turn?: boolean }) => {
      const got = (await session.voice("hear", r)) as { text?: unknown } | null;
      return { text: typeof got?.text === "string" ? got.text : "" };
    },
    "voice:listen": async (r: { pcm: string; fresh?: boolean }) => {
      const got = (await session.voice("listen", r)) as { sure?: unknown } | null;
      return { sure: Array.isArray(got?.sure) ? (got.sure as number[]) : null };
    },
    "voice:finished": async (r: { ms: number }) => {
      const got = (await session.voice("finished", r)) as { sure?: unknown } | null;
      return { sure: typeof got?.sure === "number" ? got.sure : null };
    },
    // Plugins speak only in the Mac app; Connect's page passes its voice with each line.
    "voice:picked": () => ({}),
    "voice:speak": async (r: { text: string; voice?: string }) => {
      const got = (await session.voice("speak", r)) as { wav?: unknown } | null;
      return { wav: typeof got?.wav === "string" ? got.wav : null };
    },
    // An agent's action ran on the page (`actions:run`): its agent hears how it went.
    "actions:done": async ({ id, ok, says }: { id: string; ok: boolean; says: string }) => {
      // A folder's chat runs in Connect, which asked: it hears the answer, as main does on the Mac.
      if (fromConnect.delete(id)) await session.call("actions:done", { id, ok, says });
      else session.actionDone(id, ok, says);
      return {};
    },
    // No agent kept open for a quick question here: a line it can't read is a chat.
    "intent:ask": () => ({ answer: null }),
    "settings:get": () => settings(),
    // What the web map's Settings change: the agent new chats start on, and usage sharing.
    "settings:set": (r: { defaultAgent?: string; shareUsage?: boolean }) => {
      if (r.defaultAgent) session.setDefault(r.defaultAgent);
      if (r.shareUsage !== undefined) setShareUsage(r.shareUsage);
      return settings();
    },
    "agent:status": () => ({ id: "claude-code", connected: null, reason: null, agent: null }),
    // Each agent's own choices, read once through Anur Connect, as the Mac app reads them (34.5).
    "agent:options": async ({ agent }: { agent: string }) => {
      // What the agent's last chat left, kept by Connect as the Mac app keeps it; else its own defaults.
      const kept = await session.call("agent:options", { agent }).then(
        (r) => (r as { options: SessionOption[] }).options,
        () => [],
      );
      if (kept.length > 0) {
        remembered.set(agent, kept);
        return { options: kept };
      }
      session.readChoices(agent);
      return { options: session.newChoices(agent) };
    },
    "agent:options-with": async ({
      agent,
      picks,
    }: {
      agent: string;
      picks: { id: string; value: string }[];
    }) => ({ options: await session.choicesWith(agent, picks) }),
    "agent:auth": () => ({
      agent: "claude-code",
      auth: { state: "authenticated", account: null, methods: [] },
      signIn: null,
    }),
    // Copy Anur link: Connect makes the link as the Mac app does; the browser writes the clipboard.
    "link:copy": async (r: { path: string; heading: string | null; form?: "web" | "app" }) => {
      const { link } = (await session.call("link:text", r)) as { link: string | null };
      if (link === null) return { ok: false };
      await navigator.clipboard.writeText(link);
      return { ok: true };
    },
    "clipboard:write": async ({ text, html }: { text: string; html?: string }) => {
      // With html, a rich copy too, as the Mac app's: it pastes into Docs or Notion as written.
      if (html === undefined) await navigator.clipboard.writeText(text);
      else
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/plain": new Blob([text], { type: "text/plain" }),
            "text/html": new Blob([html], { type: "text/html" }),
          }),
        ]);
      return { ok: true };
    },
    "clipboard:write-image": async ({ dataUrl }: { dataUrl: string }) => {
      // Decoded here: the page's policy lets fetch reach no data: address.
      const png = pngBlob(dataUrl);
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
      return { ok: true };
    },
    // The browser's own print, in a frame nobody sees: Save as PDF is in its dialog.
    "doc:export-pdf": ({ html }: { html: string }) =>
      printPage(html)
        ? { kind: "saved" as const, path: "" }
        : { kind: "failed" as const, reason: "The browser didn't open its print dialog." },
    "clipboard:read-text": async () => ({
      text: await navigator.clipboard.readText().catch(() => ""),
    }),
    "link:open-external": ({ url }: { url: string }) => ({ ok: openLink(url) }),
    // A link in a chat's reply: the browser's own new tab, never a tab inside the map.
    "link:open": ({ url }: { url: string }) => {
      openLink(url);
      return { tab: false };
    },
    // A copied picture (36.4): the first image on the clipboard, when there's no text with it.
    "clipboard:read-image": async () => {
      const items = await navigator.clipboard.read().catch(() => []);
      if (items.some((i) => i.types.includes("text/plain"))) return { kind: "none" as const };
      for (const i of items) {
        const type = i.types.find((t) => t.startsWith("image/"));
        if (!type) continue;
        const blob = await i.getType(type);
        return { kind: "image" as const, type, data: await toBase64(blob) };
      }
      return { kind: "none" as const };
    },
    // Pictures live in this browser with the map (36.4), found by name as Obsidian finds them.
    "image:read": ({ target }: { target: string }) => {
      const url = session.store.picture(target);
      return url ? { kind: "image" as const, path: target, dataUrl: url } : failed;
    },
    "image:save": ({ name, type, data }: { name: string; type: string; data: string }) => ({
      kind: "saved" as const,
      path: "",
      name: session.store.keepPicture(name, type, data),
    }),
    "drawing:read": () => failed,
    "drawing:create": () => failed,
    "menu:popup": ({ items, at }: { items: MenuEntry[]; at?: { x: number; y: number } }) =>
      popupMenu(items, at),
    // A bug report: the browser has no screenshot without asking, so it sends the rest.
    // Anur Connect's update in the Mac app's update pill: the same slot, the same steps.
    "update:status": () => {
      const { link } = session.get();
      return {
        state: connectUpdate(withLatest()),
        version: link.kind === "on" ? (link.app ?? "") : "",
      };
    },
    "update:check": () => {
      session.checkAgent();
      return { ok: true };
    },
    "update:download": () => {
      session.updateConnect();
      return { ok: true };
    },
    "update:restart": () => {
      usage.track("helper.update_clicked", {});
      session.updateConnect();
      return { ok: true };
    },
    // Report a Bug, as the Mac app's main opens it (with no screenshot: a browser asks first).
    "report:open": () => {
      queueMicrotask(() => {
        emit("app:command", { command: "report-bug" });
      });
      return { ok: true };
    },
    "report:prepare": () => ({
      screenshot: null,
      log: recentLog(),
      threads: JSON.stringify({ threads: session.views() }, null, 1),
      about: {
        app: `Anur web ${typeof __ANUR_WEB_VERSION__ === "string" ? __ANUR_WEB_VERSION__ : "local"}`,
        browser: navigator.userAgent,
        window: `${String(window.innerWidth)}×${String(window.innerHeight)}`,
        theme: matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
      },
    }),
    "report:send": ({
      expected,
      files,
    }: {
      expected: string;
      files: { name: string; text?: string; base64?: string }[];
    }) =>
      usage.reports.send(
        expected,
        files.map((f) => ({
          name: f.name,
          data:
            f.base64 !== undefined
              ? Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0))
              : (f.text ?? ""),
        })),
      ),
    "app:startup-mark": () => ({}),
    "app:slow": () => ({}),
    "doc:reveal": none,
    // A folder on this Mac, through Anur Connect, by the Mac app's own requests (Design - Web
    // Spaces); without a Connect that answers them, no folder is open and none are listed.
    ...Object.fromEntries(
      // Not over what the web map answers itself, for its own map: the Mac interface sends those.
      SPACE_CALLS.filter(
        (c) => !WEB_OWN.has(c) && c !== "agent:options" && c !== "actions:done",
      ).map((channel) => [
        channel,
        (request: Record<string, unknown>) =>
          session.call(channel, request).catch((e: unknown) => {
            if (channel === "spaces:list") return { spaces: [] };
            if (channel === "folder:current") return null;
            // A Connect from before 38.26 doesn't know it: no check before start.
            if (channel === "agent:tools") return { tools: [] };
            // Nor this, from before 2027-01-02: the `/` list has Anur's own actions alone.
            if (channel === "agent:commands") return { commands: [] };
            throw e;
          }),
      ]),
    ),
  };
  const listeners = new Map<string, Set<(payload: never) => void>>();
  const bridge = {
    async call(channel: string, request: unknown) {
      const answer = calls[channel];
      if (!answer) throw new Error(`The web map has no ${channel}`);
      return await answer(request as never);
    },
    on(event: string, listen: (payload: never) => void) {
      const set = listeners.get(event) ?? new Set();
      set.add(listen);
      listeners.set(event, set);
      return () => {
        set.delete(listen);
      };
    },
    pathOf: () => "",
  };
  window.anur = bridge as unknown as AnurBridge;
  // ⌘Z or ⇧⌘Z on an option kept from a chat: the chat shows it kept or not, as on the Mac.
  listenForChatSteps();

  const emit = (event: string, payload: object) => {
    for (const listen of listeners.get(event) ?? []) listen(payload as never);
  };
  // The agent coming or going, each thread that changed as a whole view, and each
  // permission prompt as it comes: as main tells the Mac's window.
  let was = ready();
  const sent = new Map<string, string>();
  for (const v of session.views()) sent.set(v.id, JSON.stringify(v));
  let promptsWere = session.get().prompts;
  const choicesWere = new Map<string, string>();
  let rowsWere = JSON.stringify(agentRows(session.get().link));
  // A reply's words and steps as they come, ahead of the thread's whole view, as main tells the
  // Mac's window: voice mode says the answer as it is written, not the turn's last word.
  session.onStream((e) => {
    emit("thread:event", e);
  });
  // A folder's events, as main tells the Mac's window: its files, and its doc changed outside.
  session.onSpaceEvent((channel, payload) => {
    if (channel === "actions:run") fromConnect.add((payload as { id: string }).id);
    if (channel === "agent:options") {
      const { agent, options } = payload as { agent: string; options: SessionOption[] };
      remembered.set(agent, options);
      choicesWere.set(agent, JSON.stringify(options));
    }
    emit(channel, payload as object);
  });
  // The agent's actions run on the page, as the Mac app's window runs them.
  session.onAction((ask) => {
    emit("actions:run", ask);
  });
  // Connect's update as it moves, for the update pill (app:update-state, as main sends Anur's).
  let updateWas = JSON.stringify(connectUpdate(withLatest()));
  const updateMoved = () => {
    const now = connectUpdate(withLatest());
    const key = JSON.stringify(now);
    if (key === updateWas) return;
    updateWas = key;
    emit("app:update-state", now);
  };
  session.subscribe(updateMoved);
  // Voice is Anur Connect's: the map's voice button asks again once Connect is there (or gone),
  // since it first asks at page load, before the connection is made.
  const hasVoice = () => {
    const link = session.get().link;
    return link.kind === "on" && link.voice;
  };
  let voiceWas = hasVoice();
  session.subscribe(() => {
    if (hasVoice() === voiceWas) return;
    voiceWas = hasVoice();
    window.dispatchEvent(new CustomEvent("anur:voice-changed"));
  });
  // Each changed thread as a whole view, at most every VIEWS_MS and always the latest: a reply
  // streamed in a burst changed its thread per chunk, and a view per chunk had the map reload its
  // chats dozens of times in a few hundred ms, which React stopped as an infinite loop (#185).
  // The words themselves go at once, as text events (onStream).
  const sendViews = latestEvery(VIEWS_MS, () => {
    const views = session.views();
    for (const v of views) {
      const now = JSON.stringify(v);
      if (sent.get(v.id) === now) continue;
      sent.set(v.id, now);
      emit("thread:event", { kind: "thread", path: FILE, thread: v });
    }
    for (const id of sent.keys())
      if (!views.some((v) => v.id === id)) {
        sent.delete(id);
        window.dispatchEvent(new CustomEvent("anur:thread-deleted", { detail: { thread: id } }));
      }
  });
  session.subscribe(() => {
    // The agents and which are on, as Connect says: the chat's agent menu follows (34.5).
    const rows = JSON.stringify(agentRows(session.get().link));
    if (was !== ready() || rows !== rowsWere) {
      was = ready();
      rowsWere = rows;
      emit("agents:changed", {});
    }
    // Each agent's own choices once Anur Connect reads them; from an older one, Claude Code's.
    const link = session.get().link;
    const agents = link.kind === "on" ? link.agents.map((a) => a.id) : ["claude-code"];
    // Read as soon as Connect can: a chat that asked while connecting asked too early.
    if (link.kind === "on" && link.probes)
      for (const row of agentRows(link)) if (row.ready) session.readChoices(row.id);
    for (const agent of agents) {
      const options = remembered.get(agent) ?? session.newChoices(agent);
      const now = JSON.stringify(options);
      if (choicesWere.get(agent) === now) continue;
      choicesWere.set(agent, now);
      if (isAgentId(agent)) emit("agent:options", { agent, options });
    }
    sendViews();
    const { prompts } = session.get();
    if (prompts === promptsWere) return;
    for (const p of prompts)
      if (!promptsWere.includes(p)) {
        const { input: _input, turn: _turn, ...event } = p;
        emit("thread:event", event);
      }
    promptsWere = prompts;
  });
  return { emit };
}

/** Only web links, with no way back to this page. */
export function openLink(url: string): boolean {
  if (!/^(https?:\/\/|mailto:)/i.test(url)) return false;
  window.open(url, "_blank", "noopener,noreferrer");
  return true;
}
