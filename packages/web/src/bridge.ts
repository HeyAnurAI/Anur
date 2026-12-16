/**
 * The web's `window.anur`: the map and the components it shares ask this
 * instead of the desktop's main process.
 */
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
import { webTrackers } from "./web-trackers.ts";
import { popupSignIn } from "./linear-sign-in.ts";
import { pngBlob } from "./png-blob.ts";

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

/** Voice mode's state as Anur Connect says it; off and missing without one that can. */
function voiceNow(got: unknown) {
  const g = (got ?? {}) as Partial<Record<"hear" | "speak" | "turn", string>> & {
    on?: unknown;
    progress?: unknown;
  };
  const part = (p: string | undefined) => (p === "ready" || p === "getting" ? p : "none");
  return {
    hear: part(g.hear),
    speak: part(g.speak),
    turn: part(g.turn),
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
  const failed = { kind: "failed", reason: "The web map can't do that yet." };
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
  // Linear, signed in and kept in step here, as the Mac app does it.
  const trackers = webTrackers(
    session,
    (event, payload) => {
      emit(event, payload);
    },
    { signIn: popupSignIn() },
  );
  const settings = () => ({
    commitAnur: null,
    defaultAgent: defaultAgentOf(session.get().link),
    autoApply: true,
    shareUsage: shareUsage(),
    name: "",
    // The web map's links open in the browser it's in: Anur's own tabs are the Mac app's.
    openLinksIn: "browser" as const,
  });
  const calls: Record<string, Call> = {
    ...trackers.calls,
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
    }) => {
      session.store.mark(r.section, {
        ...(r.status !== undefined ? { status: r.status } : {}),
        ...(r.owner !== undefined ? { owner: r.owner } : {}),
        ...(r.priority !== undefined ? { priority: r.priority } : {}),
        ...(r.due !== undefined ? { due: r.due } : {}),
        ...(r.color !== undefined ? { color: r.color } : {}),
      });
      trackers.soon();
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
    "thread:list": () => ({ threads: session.views() }),
    "thread:start": (r: {
      text: string;
      section: { index: number; path: string[] };
      message: string;
      purpose?: "build" | "check";
      asked?: boolean;
      plan?: boolean;
      options?: { id: string; value: string }[];
      agent?: string;
      voice?: boolean;
      seen?: string;
      style?: string;
    }) => {
      const made = session.startThread({ ...r, ...r.section });
      return typeof made === "string"
        ? { kind: "refused", reason: made }
        : { kind: "started", thread: made };
    },
    "thread:send": (r: {
      thread: string;
      message: string;
      voice?: boolean;
      seen?: string;
      runs?: string;
      style?: string;
      agent?: string;
      options?: { id: string; value: string }[];
    }) => {
      // Said aloud, as the Mac app sends it: the voice ask, and what changed on the map.
      const why = r.voice
        ? session.replyByVoice(r.thread, r.message, r)
        : session.reply(r.thread, r.message);
      return why ? { kind: "refused", reason: why } : { kind: "sent" };
    },
    "thread:stop": ({ thread }: { thread: string }) => {
      session.stop(thread);
      return {};
    },
    "thread:close": ({ thread, closed }: { thread: string; closed: boolean }) => {
      session.close(thread, closed);
      return { ok: true };
    },
    "thread:open-in-claude": () => ({ ok: false }),
    "thread:rename": ({ thread, title }: { thread: string; title: string }) => {
      session.rename(thread, title);
      return { ok: true };
    },
    "thread:delete": ({ thread }: { thread: string }) => {
      session.deleteThread(thread);
      return { kind: "deleted" };
    },
    "thread:use-option": ({ thread, option }: { thread: string; option: string }) => {
      session.used(thread, option, true);
      return { ok: true };
    },
    "thread:unuse-option": ({ thread, option }: { thread: string; option: string }) => {
      session.used(thread, option, false);
      return { ok: true };
    },
    "thread:skip-option": (r: { thread: string; option: string; skip: boolean }) => {
      session.skipped(r.thread, r.option, r.skip);
      return { ok: true };
    },
    "thread:explore-option": (r: {
      thread: string;
      option: string;
      ask?: string;
      options?: { id: string; value: string }[];
    }) => {
      const made = session.explore(r.thread, r.option, r.ask?.trim() || null, r.options);
      return typeof made === "string"
        ? { kind: "refused", reason: made }
        : { kind: "started", thread: made };
    },
    "thread:option": ({ thread, id, value }: { thread: string; id: string; value: string }) => {
      session.pick(thread, id, value);
      return {};
    },
    "thread:agent": ({ thread, agent }: { thread: string; agent: string }) => {
      session.threadAgent(thread, agent);
      return {};
    },
    "thread:permission": ({ request, option }: { request: string; option: string | null }) => {
      session.answer(request, option);
      return {};
    },
    // What the Mac keeps on disk, which the web map has none of: answered as nothing, and hidden.
    "thread:recent": () => ({ threads: [] }),
    "thread:undo-all": () => ({ kind: "failed", reason: "The web map can't do that." }),
    "thread:undo-created": () => ({ ok: false }),
    "thread:page-back": () => ({ ok: false }),
    "thread:auto-undo": () => ({ ok: false }),
    "thread:auto-used": () => ({ ok: false }),
    "thread:auto-taken-back": () => ({ ok: false }),
    "thread:lands": () => ({ lands: [] }),
    "findings:list": () => ({ findings: [] }),
    "finding:decide": () => ({ ok: false }),
    "decision:revise": () => ({ ok: false }),
    "inputs:list": () => ({ inputs: [] }),
    "inputs:remove": () => ({ ok: false }),
    "inputs:pick-files": () => ({ files: [] }),
    "inputs:paste-image": () => failed,
    "inputs:picture": () => failed,
    "links:of": () => ({ out: [], into: [] }),
    "history:list": () => ({ entries: [] }),
    // The agent's edits land, or wait as options: nothing previews.
    "preview:list": () => ({ previews: [] }),
    "features:get": () => ({ links: false, history: false, actions: true }),
    // Linear signs in and syncs on the Mac: here a linked task shows its number and opens it.
    // The agents Anur Connect can run on this Mac, each switched on or off there (34.5).
    "agents:list": () => ({ agents: agentRows(session.get().link) }),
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
    "voice:speak": async (r: { text: string; voice?: string }) => {
      const got = (await session.voice("speak", r)) as { wav?: unknown } | null;
      return { wav: typeof got?.wav === "string" ? got.wav : null };
    },
    // An agent's action ran on the page (`actions:run`): its agent hears how it went.
    "actions:done": ({ id, ok, says }: { id: string; ok: boolean; says: string }) => {
      session.actionDone(id, ok, says);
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
    "agent:options": ({ agent }: { agent: string }) => {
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
    "doc:export-pdf": ({ html }: { name: string; html: string }) =>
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
      return { state: connectUpdate(link), version: link.kind === "on" ? (link.app ?? "") : "" };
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
      SPACE_CALLS.filter((c) => !WEB_OWN.has(c)).map((channel) => [
        channel,
        (request: Record<string, unknown>) =>
          session.call(channel, request).catch((e: unknown) => {
            if (channel === "spaces:list") return { spaces: [] };
            if (channel === "folder:current") return null;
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
  trackers.keepInStep();
  // A reply's words and steps as they come, ahead of the thread's whole view, as main tells the
  // Mac's window: voice mode says the answer as it is written, not the turn's last word.
  session.onStream((e) => {
    emit("thread:event", e);
  });
  // A folder's events, as main tells the Mac's window: its files, and its doc changed outside.
  session.onSpaceEvent((channel, payload) => {
    emit(channel, payload as object);
  });
  // The agent's actions run on the page, as the Mac app's window runs them.
  session.onAction((ask) => {
    emit("actions:run", ask);
  });
  // A heading renamed, linked or unlinked: its issue hears in seconds.
  let textWas = session.get().text;
  session.subscribe(() => {
    if (session.get().text !== textWas) {
      textWas = session.get().text;
      trackers.soon();
    }
  });
  // Connect's update as it moves, for the update pill (app:update-state, as main sends Anur's).
  let updateWas = JSON.stringify(connectUpdate(session.get().link));
  session.subscribe(() => {
    const now = connectUpdate(session.get().link);
    const key = JSON.stringify(now);
    if (key === updateWas) return;
    updateWas = key;
    emit("app:update-state", now);
  });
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
      const options = session.newChoices(agent);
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
}

/** Only web links, with no way back to this page. */
export function openLink(url: string): boolean {
  if (!/^(https?:\/\/|mailto:)/i.test(url)) return false;
  window.open(url, "_blank", "noopener,noreferrer");
  return true;
}
