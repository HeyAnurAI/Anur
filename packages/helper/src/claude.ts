/**
 * A turn of the person's own Claude Code, run as installed and signed in by
 * them. It gets the map's tools and no others: no files, shell, web, settings,
 * skills or other servers.
 */
import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
import { z } from "zod";
import { findClaude, loginPath } from "../../desktop/src/agent/find-claude.ts";
import type { AgentInfo, AgentState } from "./protocol.ts";
import { SERVER, TOOL_NAMES } from "./mcp.ts";
import { SYSTEM } from "./prompt.ts";

const TURN_MS = 10 * 60 * 1000;

export type TurnEvent = { kind: "message" } | { kind: "text"; text: string };
export type TurnEnd =
  { kind: "done" } | { kind: "stopped" } | { kind: "no-session" } | { kind: "error"; text: string };
export type TurnInput = {
  prompt: string;
  session: string;
  resume: boolean;
  mcp: { url: string; token: string };
  signal: AbortSignal;
  on: (event: TurnEvent) => void;
};
export type Agent = {
  info: () => Promise<AgentInfo>;
  /** The agent's own sign-in; resolves when it ends, either way. */
  signIn: () => Promise<void>;
  turn: (input: TurnInput) => Promise<TurnEnd>;
};

const CLAUDE = {
  id: "claude-code",
  name: "Claude Code",
  install: "https://claude.com/product/claude-code",
};
const SIGN_IN_MS = 5 * 60 * 1000;

/** A helper started from inside another agent's session mustn't be taken for part of it. */
export function agentEnv(env: NodeJS.ProcessEnv, pathEnv?: string): NodeJS.ProcessEnv {
  return {
    ...(pathEnv ? { PATH: pathEnv } : {}),
    ...Object.fromEntries(
      Object.entries(env).filter(
        ([k]) =>
          (!k.startsWith("CLAUDE") || k === "CLAUDE_CONFIG_DIR") && !(pathEnv && k === "PATH"),
      ),
    ),
    ...(pathEnv ? { PATH: pathEnv } : {}),
    CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
  };
}

export function turnArgs(opts: {
  session: string;
  resume: boolean;
  mcpFile: string;
  model: string | undefined;
}): string[] {
  return [
    "-p",
    ...(opts.resume ? ["--resume", opts.session] : ["--session-id", opts.session]),
    "--output-format",
    "stream-json",
    "--verbose",
    "--include-partial-messages",
    "--tools",
    "",
    "--allowedTools",
    TOOL_NAMES.join(","),
    "--permission-mode",
    "dontAsk",
    "--setting-sources",
    "",
    "--disable-slash-commands",
    "--strict-mcp-config",
    "--mcp-config",
    opts.mcpFile,
    "--system-prompt",
    SYSTEM,
    ...(opts.model ? ["--model", opts.model] : []),
  ];
}

const Line = z.object({
  type: z.string(),
  parent_tool_use_id: z.string().nullish(),
  is_error: z.boolean().nullish(),
  result: z.string().nullish(),
  errors: z.array(z.string()).nullish(),
  event: z
    .object({
      type: z.string(),
      delta: z.object({ type: z.string().nullish(), text: z.string().nullish() }).nullish(),
    })
    .nullish(),
});

/** One line of stream-json, as what the page shows or how the turn ended. */
export function readLine(line: string): TurnEvent | { kind: "end"; error: string | null } | null {
  let json: unknown;
  try {
    json = JSON.parse(line);
  } catch {
    return null;
  }
  const read = Line.safeParse(json);
  if (!read.success) return null;
  const { type, event, parent_tool_use_id, is_error, result, errors } = read.data;
  if (type === "result")
    return {
      kind: "end",
      error: is_error ? errors?.join(" ") || result || "Claude Code stopped with an error." : null,
    };
  if (type !== "stream_event" || parent_tool_use_id || !event) return null;
  if (event.type === "message_start") return { kind: "message" };
  if (event.type === "content_block_delta" && event.delta?.text)
    return { kind: "text", text: event.delta.text };
  return null;
}

export function claudeCode(dir: string, opts: { command?: string; model?: string } = {}): Agent {
  // Its own empty folder, so Claude Code finds nobody's project.
  const cwd = path.join(dir, "map");
  // Opened from Finder, an app has no terminal's PATH: the login shell's, as the Mac app reads it.
  const where = async () => {
    const pathEnv = await loginPath();
    return { pathEnv, command: opts.command ?? (await findClaude(pathEnv)) };
  };
  const state = async (): Promise<AgentState> => {
    const { pathEnv, command } = await where();
    if (!command) return "missing";
    return new Promise<AgentState>((resolve) => {
      execFile(
        command,
        ["auth", "status"],
        { env: agentEnv(process.env, pathEnv), timeout: 15_000 },
        (error, stdout) => {
          if (error?.code === "ENOENT") {
            resolve("missing");
            return;
          }
          try {
            const { loggedIn } = z.object({ loggedIn: z.boolean() }).parse(JSON.parse(stdout));
            resolve(loggedIn ? "ready" : "signed-out");
          } catch {
            resolve("signed-out");
          }
        },
      );
    });
  };
  return {
    info: async () => ({ ...CLAUDE, state: await state() }),

    signIn: async () => {
      const { pathEnv, command } = await where();
      if (!command) return;
      // Claude Code's own sign-in: it opens the browser, and the helper never sees the account.
      await new Promise<void>((resolve) => {
        const child = spawn(command, ["auth", "login"], {
          env: agentEnv(process.env, pathEnv),
          stdio: "ignore",
        });
        const limit = setTimeout(() => child.kill("SIGTERM"), SIGN_IN_MS);
        const done = () => {
          clearTimeout(limit);
          resolve();
        };
        child.on("error", done);
        child.on("close", done);
      });
    },

    async turn({ prompt, session, resume, mcp, signal, on }) {
      const { pathEnv, command } = await where();
      if (!command) return { kind: "error", text: "Claude Code isn't on this Mac." };
      mkdirSync(cwd, { recursive: true, mode: 0o700 });
      // A file, not an argument: every account on the Mac can read a process's arguments.
      const mcpFile = path.join(dir, `turn-${randomUUID()}.json`);
      const servers = {
        [SERVER]: { type: "http", url: mcp.url, headers: { Authorization: `Bearer ${mcp.token}` } },
      };
      writeFileSync(mcpFile, JSON.stringify({ mcpServers: servers }), { mode: 0o600 });

      return new Promise<TurnEnd>((resolve) => {
        const child = spawn(command, turnArgs({ session, resume, mcpFile, model: opts.model }), {
          cwd,
          env: agentEnv(process.env, pathEnv),
          stdio: ["pipe", "pipe", "pipe"],
        });
        let end: { error: string | null } | null = null;
        let said = "";
        let timedOut = false;
        let settled = false;
        let hard: ReturnType<typeof setTimeout> | undefined;
        const kill = () => {
          child.kill("SIGTERM");
          hard = setTimeout(() => child.kill("SIGKILL"), 3_000);
        };
        const limit = setTimeout(() => {
          timedOut = true;
          kill();
        }, TURN_MS);
        const finish = (result: TurnEnd) => {
          if (settled) return;
          settled = true;
          clearTimeout(limit);
          clearTimeout(hard);
          signal.removeEventListener("abort", kill);
          rmSync(mcpFile, { force: true });
          resolve(result);
        };
        child.on("error", (e: NodeJS.ErrnoException) => {
          finish({
            kind: "error",
            text: e.code === "ENOENT" ? "Claude Code isn't installed on this Mac." : e.message,
          });
        });
        createInterface({ input: child.stdout }).on("line", (line) => {
          const read = readLine(line);
          if (!read) return;
          if (read.kind === "end") end = { error: read.error };
          else on(read);
        });
        child.stderr.on("data", (chunk: Buffer) => {
          said = (said + chunk.toString()).slice(-4_000);
        });
        child.stdin.on("error", () => undefined);
        // Stopped, it doesn't wait for whatever else still holds the pipes.
        child.on("exit", () => {
          if (signal.aborted) finish({ kind: "stopped" });
        });
        child.on("close", (code) => {
          if (signal.aborted) {
            finish({ kind: "stopped" });
            return;
          }
          const error = timedOut
            ? "That took over 10 minutes, so it was stopped."
            : end
              ? end.error
              : said.trim() || `Claude Code quit (${String(code)}).`;
          if (resume && /no conversation found/i.test(`${error ?? ""} ${said}`))
            finish({ kind: "no-session" });
          else finish(error === null ? { kind: "done" } : { kind: "error", text: error });
        });
        if (signal.aborted) kill();
        else signal.addEventListener("abort", kill, { once: true });
        child.stdin.end(prompt);
      });
    },
  };
}
