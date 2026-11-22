/** The socket to the helper on this Mac. Nothing reaches for it until this browser is paired. */
import {
  codeProtocol,
  DEFAULT_PORT,
  SUBPROTOCOL,
  ToPage,
  tokenProtocol,
  type AgentState,
  type ToHelper,
} from "@anur/helper/protocol";

const KEY = "anur-map.paired";
const AGAIN_MS = 3_000;

export type Link =
  /** Never paired in this browser. */
  | { kind: "none" }
  | { kind: "connecting" }
  /** Paired, and nothing answers: the helper isn't running, or the link is old. */
  | { kind: "away" }
  /** Chrome was told this site can't reach this Mac. */
  | { kind: "blocked" }
  | { kind: "on"; agent: AgentState };

type Paired = { port: number; token: string };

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
export function codeIn(hash: string): { code: string; port: number } | null {
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  const code = q.get("pair");
  const port = Number(q.get("port") ?? DEFAULT_PORT);
  return code && /^[0-9a-f]{48}$/.test(code) && Number.isInteger(port) && port > 0 && port < 65536
    ? { code, port }
    : null;
}

async function blocked(): Promise<boolean> {
  // From this Mac to itself needs no permission, whatever its state reads.
  if (location.hostname === "localhost" || location.hostname === "127.0.0.1") return false;
  try {
    // Chrome's, and not in TypeScript's list of names.
    const name = "local-network-access" as PermissionName;
    return (await navigator.permissions.query({ name })).state === "denied";
  } catch {
    return false;
  }
}

export function connectHelper(on: {
  link: (link: Link) => void;
  message: (message: ToPage) => void;
}) {
  let socket: WebSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;

  function reach(code: { code: string; port: number } | null, quiet = false) {
    clearTimeout(timer);
    const kept = paired();
    const to = code
      ? { port: code.port, protocol: codeProtocol(code.code) }
      : kept && { port: kept.port, protocol: tokenProtocol(kept.token) };
    if (!to || closed) {
      on.link({ kind: "none" });
      return;
    }
    if (!quiet) on.link({ kind: "connecting" });
    const was = socket;
    socket = null;
    was?.close();
    const ws = new WebSocket(`ws://127.0.0.1:${String(to.port)}`, [SUBPROTOCOL, to.protocol]);
    socket = ws;
    ws.onmessage = (event) => {
      if (socket !== ws) return;
      let message: ToPage;
      try {
        message = ToPage.parse(JSON.parse(String(event.data)));
      } catch {
        return;
      }
      if (message.type === "ready") {
        localStorage.setItem(KEY, JSON.stringify({ port: to.port, token: message.token }));
        on.link({ kind: "on", agent: message.agent });
      } else if (message.type === "agent") on.link({ kind: "on", agent: message.agent });
      else on.message(message);
    };
    ws.onclose = () => {
      if (socket !== ws) return;
      socket = null;
      void blocked().then((no) => {
        if (socket || closed) return;
        on.link({ kind: no ? "blocked" : "away" });
        if (paired())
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
  reach(fromAddress());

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
