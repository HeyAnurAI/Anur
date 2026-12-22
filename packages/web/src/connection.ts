/** The socket to the helper on this Mac. Nothing reaches for it until this browser is paired. */
import {
  codeProtocol,
  DEFAULT_PORT,
  MIN_CONNECT,
  PROTOCOL_VERSION,
  SUBPROTOCOL,
  ToPage,
  notUnderstood,
  tokenProtocol,
  type AgentInfo,
  type ToHelper,
  FIRST_VOICE_CALLS,
} from "@anur/helper/protocol";
import { atLeast } from "../../desktop/src/shared/version.ts";

const KEY = "anur-map.paired";
const AGAIN_MS = 3_000;
/** How long a Connect restarting into its update has before the page says it's away (34.2). */
const RESTART_MS = 60_000;

export type Link =
  /** Never paired in this browser. */
  | { kind: "none" }
  /** `asking` while Chrome asks whether this site may reach the Mac. */
  | { kind: "connecting"; asking: boolean }
  /** Paired, and nothing answers: the helper isn't open. */
  | { kind: "away" }
  /** Chrome was told this site can't reach this Mac. */
  | { kind: "blocked" }
  /** The helper's link was older than it lasts. */
  | { kind: "expired" }
  /**
   * A helper too old for this page: the version it needs and the one it has,
   * when Connect says (34.1); `updates` when it can update itself on request
   * (34.2), and `failed` when an update it tried didn't go through.
   */
  | {
      kind: "old";
      need?: string;
      have?: string;
      updates?: boolean;
      failed?: "latest" | "failed" | "unsupported";
    }
  /** Updating itself, as the page asked: the step it's on, and the version coming (34.2). */
  | {
      kind: "updating";
      phase: "checking" | "downloading" | "waiting" | "restarting";
      version?: string;
    }
  /** A browser or computer the agent can't connect from. */
  | { kind: "unsupported" }
  /**
   * Connected: the agent chats run on, every agent Anur supports as Connect
   * found them (just `agent` from an older Connect), and Connect's version.
   */
  | {
      kind: "on";
      agent: AgentInfo;
      agents: AgentInfo[];
      app: string | null;
      /** The agent new chats start on, and a newer Connect its updater has seen (34.3). */
      start: string | null;
      newer: string | null;
      updates: boolean;
      /** It reads an agent's own choices when asked (34.5). */
      probes: boolean;
      /** It keeps files a turn brings for its agent to read (35.7). */
      files: boolean;
      /** It hears and speaks for voice mode, with the Mac app's models. */
      voice: boolean;
      /** Voice mode's calls it answers: asked another, it would close the connection. */
      voiceCalls: readonly string[];
      /** The Mac app's requests it answers for a folder on this Mac (Design - Web Spaces). */
      calls: string[];
    };

type Paired = { port: number; token: string };

/** What Connect's ready means for the page: too old for it, or connected with its agents (34.1). */
export function linkOf(ready: Extract<ToPage, { type: "ready" }>): Link {
  // A first helper sends its agent as a word, and no version.
  if ((ready.version ?? 1) < PROTOCOL_VERSION || typeof ready.agent === "string")
    return { kind: "old" };
  const app = ready.app ?? null;
  if (app && !atLeast(app, MIN_CONNECT))
    return { kind: "old", need: MIN_CONNECT, have: app, updates: ready.updates === true };
  return {
    kind: "on",
    agent: ready.agent,
    agents: ready.agents ?? [ready.agent],
    app,
    start: ready.default ?? null,
    newer: ready.newer ?? null,
    updates: ready.updates === true,
    probes: ready.probes === true,
    files: ready.files === true,
    voice: ready.voice === true,
    voiceCalls: ready.voiceCalls ?? FIRST_VOICE_CALLS,
    calls: ready.calls ?? [],
  };
}
type Code = { code: string; port: number; until: number | null };

function paired(): Paired | null {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Paired> | null;
    return kept && typeof kept.port === "number" && typeof kept.token === "string"
      ? { port: kept.port, token: kept.token }
      : null;
  } catch {
    return null;
  }
}

/** The code in the helper's link, taken out of the address at once. */
export function codeIn(hash: string): Code | null {
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  const code = q.get("pair");
  const port = Number(q.get("port") ?? DEFAULT_PORT);
  const until = Number(q.get("until"));
  return code && /^[0-9a-f]{48}$/.test(code) && Number.isInteger(port) && port > 0 && port < 65536
    ? { code, port, until: Number.isFinite(until) && until > 0 ? until : null }
    : null;
}

/** From this Mac to itself, Chrome asks nothing. */
const local = () => location.hostname === "localhost" || location.hostname === "127.0.0.1";

async function permission(): Promise<PermissionState | null> {
  if (local()) return null;
  try {
    // Chrome's, and not in TypeScript's list of names.
    const name = "local-network-access" as PermissionName;
    return (await navigator.permissions.query({ name })).state;
  } catch {
    return null;
  }
}

/** Chrome or another Chromium browser, on a Mac: where the helper is, and the page may reach it. */
export function supported(nav: {
  platform: string;
  userAgent: string;
  userAgentData?: { brands: { brand: string }[] };
}): boolean {
  const mac = /^Mac/.test(nav.platform) && !/iPhone|iPad/.test(nav.userAgent);
  const chromium =
    nav.userAgentData?.brands.some((b) => b.brand === "Chromium") ?? /Chrome\//.test(nav.userAgent);
  return mac && chromium;
}

export function connectHelper(on: {
  link: (link: Link) => void;
  message: (message: ToPage) => void;
}) {
  let socket: WebSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  /** Connect said it's restarting into its update, and when: across the socket it closes (34.2). */
  let restarting = false;
  let restartedAt = 0;
  const nav = navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } };

  function reach(code: Code | null, quiet = false) {
    clearTimeout(timer);
    if (code?.until && code.until < Date.now()) {
      on.link({ kind: "expired" });
      return;
    }
    const kept = paired();
    const to = code
      ? { port: code.port, protocol: codeProtocol(code.code) }
      : kept && { port: kept.port, protocol: tokenProtocol(kept.token) };
    if (!to || closed) {
      on.link({ kind: "none" });
      return;
    }
    if (!quiet) on.link({ kind: "connecting", asking: false });
    void permission().then((state) => {
      if (state === "prompt" && socket === ws) on.link({ kind: "connecting", asking: true });
    });
    const was = socket;
    socket = null;
    was?.close();
    const ws = new WebSocket(`ws://127.0.0.1:${String(to.port)}`, [SUBPROTOCOL, to.protocol]);
    socket = ws;
    let opened = false;
    /** The link while it was still too old, for an update that doesn't go through. */
    let wasOld: Link | null = null;
    /** The link as Connect last said, for agent changes after its ready. */
    let last: Link | null = null;
    ws.onmessage = (event) => {
      if (socket !== ws) return;
      let raw: unknown;
      try {
        raw = JSON.parse(String(event.data));
      } catch {
        return;
      }
      const read = ToPage.safeParse(raw);
      if (!read.success) {
        const answer = notUnderstood(raw);
        if (answer) ws.send(JSON.stringify(answer));
        return;
      }
      const message = read.data;
      if (message.type === "ready") {
        opened = true;
        localStorage.setItem(KEY, JSON.stringify({ port: to.port, token: message.token }));
        restarting = false;
        const link = linkOf(message);
        wasOld = link.kind === "old" ? link : null;
        last = link;
        on.link(link);
      } else if (message.type === "agent") {
        if (typeof message.agent !== "string" && last?.kind === "on") {
          last = {
            ...last,
            agent: message.agent,
            agents: message.agents ?? [message.agent],
            start: message.default ?? last.start,
          };
          on.link(last);
        }
      } else if (message.type === "update") {
        const { phase, version } = message;
        if (phase === "latest" || phase === "failed" || phase === "unsupported")
          on.link({ ...(wasOld ?? { kind: "old" }), kind: "old", failed: phase });
        else {
          restarting = phase === "restarting";
          if (restarting) restartedAt = Date.now();
          on.link({ kind: "updating", phase, ...(version ? { version } : {}) });
        }
      } else on.message(message);
    };
    ws.onclose = () => {
      if (socket !== ws) return;
      socket = null;
      void permission().then((state) => {
        if (socket || closed) return;
        // A code's helper refuses it once it's over: the link was too old.
        const late = !opened && code?.until !== null && code !== null && code.until < Date.now();
        // Restarting into its update: still "updating" until the new one answers, for a minute at most.
        if (restarting && Date.now() - restartedAt < RESTART_MS)
          on.link({ kind: "updating", phase: "restarting" });
        else on.link({ kind: state === "denied" ? "blocked" : late ? "expired" : "away" });
        if (paired() && state !== "denied")
          timer = setTimeout(() => {
            reach(null, true);
          }, AGAIN_MS);
      });
    };
  }

  const fromAddress = () => {
    const code = codeIn(location.hash);
    if (code) history.replaceState(null, "", location.pathname);
    return code;
  };
  const onHash = () => {
    const code = fromAddress();
    if (code) reach(code);
  };
  window.addEventListener("hashchange", onHash);
  if (supported(nav)) reach(fromAddress());
  else on.link({ kind: "unsupported" });

  return {
    send(message: ToHelper): boolean {
      if (socket?.readyState !== WebSocket.OPEN) return false;
      socket.send(JSON.stringify(message));
      return true;
    },
    close() {
      closed = true;
      clearTimeout(timer);
      window.removeEventListener("hashchange", onHash);
      socket?.close();
    },
  };
}

/** The agent, once it's connected and signed in. */
export const readyAgent = (link: Link): AgentInfo | null =>
  link.kind === "on" && link.agent.state === "ready" ? link.agent : null;
