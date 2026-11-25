/**
 * The web's `window.anur`: the map and the components it shares ask this
 * instead of the desktop's main process.
 */
import { FILE } from "./agent-changes.ts";
import type { AnurBridge } from "./shared.ts";
import { readyAgent } from "./connection.ts";
import { popupMenu } from "./menu.ts";
import type { MenuEntry } from "../../desktop/src/shared/ipc-contract.ts";
import type { Reports } from "@anur/services";
import { recentLog } from "./recent-log.ts";
import type { Session } from "./session.ts";
import type { Analytics, UsageEventName } from "@anur/services";

type Call = (request: never) => unknown;
declare const __ANUR_WEB_VERSION__: string | undefined;

export function installBridge(
  session: Session,
  usage: Pick<Analytics, "track"> & { reports: Reports },
) {
  const none = () => ({ ok: false });
  const failed = { kind: "failed", reason: "The web map can't do that yet." };
  const ready = () => {
    const { link } = session.get();
    return readyAgent(link) !== null;
  };
  const calls: Record<string, Call> = {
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
    }) => {
      session.store.mark(r.section, {
        ...(r.status !== undefined ? { status: r.status } : {}),
        ...(r.owner !== undefined ? { owner: r.owner } : {}),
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
    "thread:list": () => ({ threads: session.store.threads() }),
    "thread:delete": ({ thread }: { thread: string }) => {
      session.deleteThread(thread);
      return { kind: "deleted" };
    },
    // The agent's edits land, or wait as options: nothing previews.
    "preview:list": () => ({ previews: [] }),
    "features:get": () => ({ links: true, history: false, actions: true }),
    "agents:list": () => ({
      agents: [
        {
          id: "claude-code",
          name: readyAgent(session.get().link)?.name ?? "Your agent",
          on: ready(),
          ready: ready(),
          version: null,
          fix: null,
          install: null,
          soon: false,
        },
      ],
    }),
    "settings:get": () => ({
      commitAnur: null,
      defaultAgent: "claude-code",
      autoApply: true,
      name: "",
    }),
    "agent:status": () => ({ id: "claude-code", connected: null, reason: null, agent: null }),
    "agent:options": () => ({ options: [] }),
    "agent:auth": () => ({
      agent: "claude-code",
      auth: { state: "authenticated", account: null, methods: [] },
      signIn: null,
    }),
    "clipboard:write": async ({ text }: { text: string }) => {
      await navigator.clipboard.writeText(text);
      return { ok: true };
    },
    "clipboard:read-text": async () => ({
      text: await navigator.clipboard.readText().catch(() => ""),
    }),
    "link:open-external": ({ url }: { url: string }) => ({ ok: openLink(url) }),
    "image:read": () => failed,
    "image:save": () => failed,
    "drawing:read": () => failed,
    "drawing:create": () => failed,
    "menu:popup": ({ items }: { items: MenuEntry[] }) => popupMenu(items),
    // A bug report: the browser has no screenshot without asking, so it sends the rest.
    "report:prepare": () => ({
      screenshot: null,
      log: recentLog(),
      threads: JSON.stringify({ threads: session.store.threads() }, null, 1),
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

  const emit = (event: string, payload: object) => {
    for (const listen of listeners.get(event) ?? []) listen(payload as never);
  };
  // The first question looks again when the agent comes or goes, and the map
  // when what it draws of a thread changes, which isn't every streamed word.
  let was = ready();
  const drawnOf = () =>
    JSON.stringify(session.store.threads().map((t) => ({ ...t, lastAt: null, lastReply: null })));
  let drawn = drawnOf();
  let threadsWere = session.get().threads;
  let turnsWere = session.get().turns;
  session.subscribe(() => {
    if (was !== ready()) {
      was = ready();
      emit("agents:changed", {});
    }
    const { threads, turns } = session.get();
    if (threads === threadsWere && turns === turnsWere) return;
    threadsWere = threads;
    turnsWere = turns;
    const now = drawnOf();
    if (now === drawn) return;
    drawn = now;
    emit("thread:event", { kind: "thread", path: FILE });
  });
}

/** Only web links, with no way back to this page. */
export function openLink(url: string): boolean {
  if (!/^(https?:\/\/|mailto:)/i.test(url)) return false;
  window.open(url, "_blank", "noopener,noreferrer");
  return true;
}
