import { PluginHost } from "@anur/core";
import { pluginById } from "../plugins/index.ts";
import { readFileSync } from "node:fs";
import { createConnection } from "node:net";
import path from "node:path";
import { createInterface } from "node:readline";
import { TERMINAL_TOOLS, TOOLS, WEB_ACT_TOOL, WEB_OPEN_TOOL, WEB_READ_TOOL } from "./tool-list.ts";

/**
 * Anur's MCP server (Agents and Models, "How the MCP server is reached";
 * task 3.12). The agent starts it as a small stdio program for one thread's
 * session, with that thread's token in its environment, never on its
 * command line. Each tool call goes on to Anur over one local socket that
 * only the person's account can open, and every request carries the token.
 *
 * It speaks just enough MCP for its tools: initialize, tools/list and
 * tools/call, as JSON-RPC lines on stdin and stdout.
 */

type Rpc = { jsonrpc: "2.0"; id?: number | string | null; method?: string; params?: unknown };

/**
 * Two ways in. Started for one of Anur's threads, the socket and a token
 * for that thread come in the environment. Started by the person's own
 * Claude Code from the `/anur` skill (6.4), there is no thread: the socket
 * and a terminal token are read, each call, from a file Anur writes on
 * launch that only the person can read, so a restarted Anur is found again.
 */
/**
 * The tools a thread's agent calls on most turns, in its prompt from the
 * start: deferred behind Claude Code's tool search, each first use cost a
 * whole extra round trip (2026-12-04). The rest load when asked for.
 */
const UP_FRONT = new Set([
  "anur_search_sections",
  "anur_offer_options",
  "anur_note_decision",
  "anur_propose_finding",
  "anur_propose_action",
  "anur_read_section",
  // A new map's first turn reads its inputs and outline: ~390 tokens for all three.
  "anur_list_inputs",
  "anur_read_input",
  "anur_outline",
]);
// With voice mode on, a chat acts on the app most turns; otherwise the tool waits behind tool search (~340 tokens).
if (process.env.ANUR_VOICE === "1") UP_FRONT.add("anur_run_action");
const loadedUpFront = <T extends { name: string }>(t: T) =>
  UP_FRONT.has(t.name) ? { ...t, _meta: { "anthropic/alwaysLoad": true } } : t;

const terminalFile = process.env.ANUR_TERMINAL ?? "";

/** Plugins the folder switched on (group 19): their MCP tools run here, in this process. */
const plugins = new PluginHost("mcp");
const pluginsReady = Promise.all(
  (process.env.ANUR_PLUGINS ?? "")
    .split(",")
    .flatMap((id) => {
      const p = pluginById(id.trim());
      return p ? [p] : [];
    })
    .map((p) =>
      plugins.load(p).catch((e: unknown) => {
        process.stderr.write(`Anur couldn't load plugin ${p.manifest.id}: ${String(e)}\n`);
      }),
    ),
);
const pluginTools = () =>
  plugins
    .mcpTools()
    .map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema }));
const inTerminal = !process.env.ANUR_TOKEN && terminalFile !== "";

function reach(): { socket: string; token: string } | null {
  if (!inTerminal)
    return { socket: process.env.ANUR_SOCKET ?? "", token: process.env.ANUR_TOKEN ?? "" };
  try {
    const t = JSON.parse(readFileSync(terminalFile, "utf8")) as {
      socket?: unknown;
      token?: unknown;
    };
    return typeof t.socket === "string" && typeof t.token === "string"
      ? { socket: t.socket, token: t.token }
      : null;
  } catch {
    return null;
  }
}

/**
 * Settings → Browser → Let agents use Anur's browser: a thread is told when its
 * session starts; a terminal reads Anur's file, which Anur rewrites when it changes.
 */
function browserOn(): boolean {
  if (!inTerminal) return process.env.ANUR_BROWSER === "1";
  try {
    return (
      (JSON.parse(readFileSync(terminalFile, "utf8")) as { browser?: unknown }).browser === true
    );
  } catch {
    return false;
  }
}

/** Anur's own tools for this session: the browser's only while it's on. */
const ownTools = () => [
  ...(inTerminal ? TERMINAL_TOOLS : TOOLS),
  ...(browserOn() ? [WEB_OPEN_TOOL, WEB_READ_TOOL, WEB_ACT_TOOL] : []),
];

function write(message: object): void {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

/** One tool call, answered by Anur over the socket. */
function call(
  tool: string,
  args: unknown,
): Promise<{ text?: string; error?: string; image?: { data: string; mimeType: string } }> {
  // Anur closed: from a terminal, every tool works on the session's repo from disk,
  // through the same code as with Anur open (P0.5). Loaded only then: it is far
  // heavier than this program's start needs.
  const closed = (): Promise<{ text?: string; error?: string }> =>
    inTerminal
      ? import("../main/claude-skill/offline.ts")
          .then(async (m) =>
            m.closedApp(tool, (args ?? {}) as Record<string, unknown>, {
              cwd: process.cwd(),
              appSupport: path.dirname(path.dirname(terminalFile)),
              meaning: await m.meaningFromTerminalFile(terminalFile),
            }),
          )
          .catch((e: unknown) => ({ error: `Anur is closed, and this failed: ${String(e)}` }))
      : Promise.resolve({ error: "Anur isn't open. Ask the person to open Anur, then try again." });
  const to = reach();
  if (!to) return closed();
  return new Promise((resolve) => {
    const conn = createConnection(to.socket);
    let buf = "";
    const done = (r: { text?: string; error?: string }) => {
      conn.destroy();
      resolve(r);
    };
    conn.on("data", (d) => {
      buf += d.toString();
      const nl = buf.indexOf("\n");
      if (nl < 0) return;
      try {
        done(JSON.parse(buf.slice(0, nl)) as { text?: string; error?: string });
      } catch {
        done({ error: "Anur's answer couldn't be read." });
      }
    });
    conn.on("error", () => {
      conn.destroy();
      void closed().then(resolve);
    });
    // From a terminal, where the agent runs: Anur finds its chat from there.
    const sent = inTerminal ? { ...(args as object), _cwd: process.cwd() } : args;
    conn.write(`${JSON.stringify({ token: to.token, tool, args: sent })}\n`);
  });
}

async function handle(m: Rpc): Promise<void> {
  if (m.id === undefined || m.id === null) return; // A notification: nothing to answer.
  const reply = (result: object) => {
    write({ jsonrpc: "2.0", id: m.id, result });
  };
  switch (m.method) {
    case "initialize": {
      const asked = (m.params as { protocolVersion?: unknown } | undefined)?.protocolVersion;
      reply({
        protocolVersion: typeof asked === "string" ? asked : "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "anur", version: "1" },
      });
      return;
    }
    case "ping":
      reply({});
      return;
    case "tools/list":
      await pluginsReady;
      reply({
        tools: [...(inTerminal ? ownTools() : ownTools().map(loadedUpFront)), ...pluginTools()],
      });
      return;
    case "tools/call": {
      const p = (m.params ?? {}) as { name?: unknown; arguments?: unknown };
      const name = typeof p.name === "string" ? p.name : "";
      await pluginsReady;
      const own = plugins.mcpTools().find((t) => t.name === name);
      if (own) {
        const r = await own
          .call(p.arguments ?? {}, { folder: process.env.ANUR_FOLDER ?? process.cwd() })
          .catch((e: unknown) => ({ error: String(e) }));
        reply(
          "error" in r
            ? { content: [{ type: "text", text: r.error }], isError: true }
            : { content: [{ type: "text", text: r.text }] },
        );
        return;
      }
      if (!ownTools().some((t) => t.name === name)) {
        reply({ content: [{ type: "text", text: `Anur has no tool ${name}.` }], isError: true });
        return;
      }
      const r = await call(name, p.arguments ?? {});
      reply(
        r.error
          ? { content: [{ type: "text", text: r.error }], isError: true }
          : {
              content: [
                { type: "text", text: r.text ?? "" },
                ...(r.image
                  ? [{ type: "image", data: r.image.data, mimeType: r.image.mimeType }]
                  : []),
              ],
            },
      );
      return;
    }
    default:
      write({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Method not found" } });
  }
}

createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  try {
    void handle(JSON.parse(line) as Rpc);
  } catch {
    write({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
  }
});
