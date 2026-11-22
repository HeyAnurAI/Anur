/**
 * The helper's one port, on loopback: the paired page's socket, and the map's
 * tools for the Claude Code of each turn running now. The page owns the map, so
 * every tool call is carried out there.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { WebSocketServer, type WebSocket } from "ws";
import { z } from "zod";
import type { Agent } from "./claude.ts";
import { answerMcp, type RunTool } from "./mcp.ts";
import { createPairing } from "./pairing.ts";
import { promptFor } from "./prompt.ts";
import { PROTOCOL_VERSION, SUBPROTOCOL, ToHelper, type Ask, type ToPage } from "./protocol.ts";

const TOOL_MS = 30_000;
/** Threads answering at once: each is a Claude Code of hundreds of MB. */
const AT_ONCE = 4;
const BODY_MAX = 2_000_000;

async function readBody(request: IncomingMessage): Promise<unknown> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > BODY_MAX) throw new Error("too big");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

/** Only sessions made here resume: a paired page can't reach the person's other chats. */
function ownSessions(dir: string) {
  const file = path.join(dir, "sessions.json");
  let ids: string[] = [];
  try {
    ids = z.array(z.string()).parse(JSON.parse(readFileSync(file, "utf8")));
  } catch {
    // None yet.
  }
  return {
    has: (id: string) => ids.includes(id),
    add(id: string) {
      ids = [...ids.filter((x) => x !== id), id].slice(-1000);
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      writeFileSync(file, JSON.stringify(ids), { mode: 0o600 });
    },
  };
}

export async function startHelper(opts: {
  dir: string;
  origin: string;
  port: number;
  token: string;
  agent: Agent;
  /** Hears how many pages are connected, and the agent as last read. */
  onStatus?: (status: { pages: number; agent: string | null }) => void;
}) {
  let port = opts.port;
  const host = () => `127.0.0.1:${String(port)}`;
  const pairing = createPairing({ token: opts.token, origin: opts.origin, host });
  const sessions = ownSessions(opts.dir);
  let lastAgent: string | null = null;
  const status = () => {
    opts.onStatus?.({ pages: sockets.clients.size, agent: lastAgent });
  };
  const readAgent = async () => {
    const info = await opts.agent.info();
    lastAgent = info.state === "ready" ? `${info.name} connected` : info.state;
    status();
    return info;
  };
  /** Turns running, each by the token its agent holds. */
  const running = new Map<string, { session: string | null; run: RunTool; stop: () => void }>();

  const toAgent = async (request: IncomingMessage, response: ServerResponse) => {
    const bearer = /^Bearer ([0-9a-f]{48})$/.exec(request.headers.authorization ?? "")?.[1];
    const now = bearer ? running.get(bearer) : undefined;
    // A browser always names its origin on a POST, so none may carry one.
    const ours =
      now &&
      request.url === "/mcp" &&
      request.headers.origin === undefined &&
      request.headers.host === host();
    if (!ours) {
      response.writeHead(404).end();
      return;
    }
    if (request.method !== "POST") {
      response.writeHead(405).end();
      return;
    }
    const answer = await answerMcp(await readBody(request), now.run);
    if (answer === null) response.writeHead(202).end();
    else
      response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(answer));
  };
  const http = createServer((request, response) => {
    toAgent(request, response).catch(() => {
      response.writeHead(400).end();
    });
  });

  const sockets = new WebSocketServer({
    noServer: true,
    maxPayload: BODY_MAX,
    // Never echo the code or token back.
    handleProtocols: () => SUBPROTOCOL,
  });
  http.on("upgrade", (request, socket, head) => {
    const protocols = (request.headers["sec-websocket-protocol"] ?? "")
      .split(",")
      .map((p) => p.trim());
    const { origin, host: asked } = request.headers;
    if (!pairing.allows({ origin, host: asked, protocols })) {
      socket.end("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
      return;
    }
    sockets.handleUpgrade(request, socket, head, (page) => {
      serve(page);
    });
  });

  function serve(page: WebSocket) {
    const send = (message: ToPage) => {
      if (page.readyState === page.OPEN) page.send(JSON.stringify(message));
    };
    const waiting = new Map<string, (said: { ok: boolean; text: string }) => void>();
    const mine = new Map<string, () => void>();

    async function ask(a: Ask) {
      const refuse = (error: string) => {
        send({ type: "done", turn: a.turn, stopped: false, error });
      };
      const turns = [...running.values()];
      if (a.session && turns.some((t) => t.session === a.session)) {
        refuse("This thread is still answering.");
        return;
      }
      if (turns.length >= AT_ONCE) {
        refuse("Four threads are answering. Try again when one is done.");
        return;
      }
      const abort = new AbortController();
      const calls = new Set<(said: { ok: boolean; text: string }) => void>();
      const stop = () => {
        abort.abort();
        for (const answer of calls) answer({ ok: false, text: "The turn was stopped." });
      };
      mine.set(a.turn, stop);
      const token = randomBytes(24).toString("hex");
      const run: RunTool = (tool) => {
        if (abort.signal.aborted)
          return Promise.resolve({ ok: false, text: "The turn was stopped." });
        const call = randomUUID();
        return new Promise((resolve) => {
          const timer = setTimeout(() => {
            answer({
              ok: false,
              text: "The map didn't answer, so nothing is known to have changed.",
            });
          }, TOOL_MS);
          const answer = (said: { ok: boolean; text: string }) => {
            clearTimeout(timer);
            waiting.delete(call);
            calls.delete(answer);
            resolve(said);
          };
          waiting.set(call, answer);
          calls.add(answer);
          send({ type: "tool", turn: a.turn, call, tool });
        });
      };
      running.set(token, { session: a.session, run, stop });

      const attempt = async (resume: string | null) => {
        const session = resume ?? randomUUID();
        if (!resume) sessions.add(session);
        send({ type: "session", turn: a.turn, session, resumed: resume !== null });
        return opts.agent.turn({
          prompt: promptFor(a, resume === null),
          session,
          resume: resume !== null,
          mcp: { url: `http://${host()}/mcp`, token },
          signal: abort.signal,
          on: (e) => {
            if (e.kind === "text") send({ type: "text", turn: a.turn, text: e.text });
            else send({ type: "message", turn: a.turn });
          },
        });
      };
      let stopped = false;
      let error: string | null = null;
      try {
        let end = await attempt(a.session && sessions.has(a.session) ? a.session : null);
        // Gone from the Mac: a new one, from the map and what was said.
        if (end.kind === "no-session") end = await attempt(null);
        stopped = end.kind === "stopped";
        if (end.kind === "error") error = end.text;
        else if (end.kind === "no-session") error = "Claude Code couldn't start a session.";
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
      } finally {
        running.delete(token);
        mine.delete(a.turn);
        send({ type: "done", turn: a.turn, stopped, error });
      }
    }

    page.on("message", (data: Buffer) => {
      let message: ToHelper;
      try {
        message = ToHelper.parse(JSON.parse(data.toString("utf8")));
      } catch {
        page.close(1008, "not understood");
        return;
      }
      if (message.type === "ask") void ask(message);
      else if (message.type === "stop") {
        mine.get(message.turn)?.();
      } else if (message.type === "check-agent")
        void readAgent().then((agent) => {
          send({ type: "agent", agent });
        });
      else if (message.type === "sign-in")
        void opts.agent
          .signIn()
          .then(readAgent)
          .then((agent) => {
            send({ type: "agent", agent });
          });
      else waiting.get(message.call)?.({ ok: message.ok, text: message.text });
    });
    page.on("error", () => undefined);
    page.on("close", () => {
      for (const stop of mine.values()) stop();
      status();
    });
    status();
    void readAgent().then((agent) => {
      send({ type: "ready", token: opts.token, version: PROTOCOL_VERSION, agent });
    });
  }

  await new Promise<void>((resolve, reject) => {
    http.once("error", reject);
    http.listen(port, "127.0.0.1", resolve);
  });
  const address = http.address();
  if (address && typeof address === "object") port = address.port;

  return {
    port,
    /** A link that pairs the page that opens it, once, until it says. */
    link: () => {
      const code = pairing.newCode();
      return `${opts.origin}/#pair=${code.value}&port=${String(port)}&until=${String(code.until)}`;
    },
    pages: () => sockets.clients.size,
    async close() {
      for (const turn of running.values()) turn.stop();
      for (const page of sockets.clients) page.terminate();
      sockets.close();
      http.closeAllConnections();
      await new Promise((resolve) => http.close(resolve));
    },
  };
}
