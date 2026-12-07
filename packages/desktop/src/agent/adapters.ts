import { THREAD_SESSION_ENV } from "@anur/system";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { KIRO_MIN, type AgentId } from "../shared/agents.ts";
import { atLeast } from "../shared/version.ts";
import { rulePath } from "./deny-rules.ts";

/** Re-exported for the Mac app's callers; Anur Connect reads them from `shared/`. */
export { atLeast, KIRO_MIN };
/**
 * Each agent Anur can drive, behind one interface. The host speaks ACP to
 * every agent the same way; an adapter says only how to start that agent's
 * ACP adapter and how to put Anur's guard (its hook and deny rules) into
 * that agent's own settings. Adding Codex or Gemini CLI is a new adapter
 * plus its own thread check, not a change to threads.
 */

/** What every thread's session must carry, whatever the agent. */
export type Guard = {
  /** The hook program, run before every tool call and at session start. */
  hook: { command: string; args: string[] };
  /** The hook's config for this thread, which `hook` names as its last argument. */
  config: string;
  /** `.anur/`, closed to the agent's own file tools. */
  anurDir: string;
  /** Every home's `.anur/`, closed the same way (18.15.2). */
  anurDirs?: string[];
  /** This thread's working copies, part of the agent's workspace. */
  copies: string;
};

/**
 * How an agent starts Anur's hook: Electron itself, run as Node. On a Mac
 * `env` sets that for the hook alone. Windows has no such program, and a hook
 * there must be a program with no shell around it: the hook inherits the
 * setting from the agent, which Anur started with it.
 */
export function hookCommand(
  node: string,
  script: string,
  config: string,
  platform: NodeJS.Platform = process.platform,
): Guard["hook"] {
  return platform === "win32"
    ? { command: node, args: [script, config] }
    : { command: "/usr/bin/env", args: ["ELECTRON_RUN_AS_NODE=1", node, script, config] };
}

export type Launch = {
  command: string;
  args: string[];
  env: Record<string, string>;
  /** The agent's own version, for each turn's record. */
  version: string | null;
};

export interface AgentAdapter {
  id: AgentId;
  name: string;
  adapterVersion: string;
  /** How to start the agent's ACP adapter, or why it can't start. */
  launch(): Promise<Launch | { fail: string }>;
  /** The session's `_meta`: Anur's guard in the agent's own settings, and the tools it may use. */
  sessionMeta(
    guard: Guard,
    tools?: readonly string[] | null,
    /** What a session adds, as Anur Connect's does (34.11): a system prompt to append, tools that never ask. */
    more?: { system?: string | null; allow?: readonly string[] | null },
  ): Record<string, unknown>;
  /** The hook's form: Claude Code's, or Kiro's (its tool names, one global hook, exit 2). */
  hookFlavor?: "claude" | "kiro";
  /** Extra `clientCapabilities._meta` for initialize, such as Kiro's switch for its hooks. */
  clientMeta?: Record<string, unknown>;
  /** Where the session's start hook checks in, when not the thread's own log. */
  startLog?: string;
  /** A step's title as Claude Code would write it, which Think's labels read. */
  toolTitle?(title: string, input: unknown): string;
  /** Tell the hook which thread a session is, once the agent has named the session. */
  bindSession?(sessionId: string, guard: Guard): Promise<void>;
}

/**
 * Kiro, through its own ACP server (`kiro-cli acp`), run as the person's
 * install and sign-in. Its guard is one global hook Anur installs in
 * ~/.kiro/hooks/: it acts only in sessions carrying ANUR_KIRO, and finds
 * each session's thread from the file `bindSession` writes.
 */
export function kiro(opts: {
  /** Anur's folder for Kiro: session bindings and the start check-ins. */
  dir: string;
  locate: () => Promise<{ kiro: string | null; version: string | null; path: string }>;
  /** Whether Anur's hook is in Kiro's global hooks, pointing at this app. */
  hookInstalled: () => Promise<boolean>;
}): AgentAdapter {
  return {
    id: "kiro",
    name: "Kiro",
    adapterVersion: "built-in",
    hookFlavor: "kiro",
    // Kiro loads hooks over ACP only when the client asks for them (spike, 2026-11-19).
    clientMeta: { kiro: { hooks: { enabled: true, v2: true } } },
    startLog: path.join(opts.dir, "start.jsonl"),
    async launch() {
      const found = await opts.locate();
      if (!found.kiro)
        return {
          fail: "Kiro CLI isn't installed. Install it, sign in once with kiro-cli login, then try again.",
        };
      if (!found.version || !atLeast(found.version, KIRO_MIN))
        return { fail: `Kiro CLI ${KIRO_MIN} or later is needed. Run kiro-cli update.` };
      if (!(await opts.hookInstalled()))
        return { fail: "Anur's hook isn't in Kiro. Turn Kiro on in Settings → Agents." };
      await mkdir(path.join(opts.dir, "sessions"), { recursive: true });
      return {
        command: found.kiro,
        args: ["acp", "--agent-engine", "v3", "--auth-method", "cli"],
        env: { PATH: found.path, ANUR_KIRO: opts.dir, [THREAD_SESSION_ENV]: "1" },
        version: found.version,
      };
    },
    sessionMeta() {
      return {};
    },
    toolTitle: kiroToolTitle,
    async bindSession(sessionId, guard) {
      if (!/^[\w.-]+$/.test(sessionId)) throw new Error(`Kiro named a session oddly: ${sessionId}`);
      await writeFile(
        path.join(opts.dir, "sessions", `${sessionId}.json`),
        JSON.stringify({ config: guard.config }),
      );
    },
  };
}

/**
 * A folder as a permission rule names it. Claude Code reads a Windows path
 * in POSIX form: `C:\Users\ana` is `/c/Users/ana`.
 */
export const ruleDir = (dir: string, platform: NodeJS.Platform = process.platform) =>
  rulePath(dir, platform === "win32");

/** Claude Code, through its ACP adapter, run as the person's own install. */
export function claudeCode(opts: {
  node: string;
  nodeEnv: Record<string, string>;
  adapter: string;
  adapterVersion: string;
  locate: () => Promise<{ claude: string | null; version: string | null; path: string }>;
  /** Git for Windows' bash.exe, which a thread on Windows needs; never asked elsewhere. */
  gitBash?: (pathEnv: string) => Promise<string | null>;
  platform?: NodeJS.Platform;
}): AgentAdapter {
  const platform = opts.platform ?? process.platform;
  return {
    id: "claude-code",
    name: "Claude Code",
    adapterVersion: opts.adapterVersion,
    async launch() {
      const found = await opts.locate();
      if (!found.claude)
        return {
          fail: "You don't have Claude Code installed. Install it, then try again.",
        };
      // On Windows the agent has two shells. Anur's guard reads commands as
      // bash does, so a thread runs with Git's bash and PowerShell off.
      const bash = platform === "win32" ? ((await opts.gitBash?.(found.path)) ?? null) : null;
      if (platform === "win32" && !bash)
        return {
          fail: "Git for Windows isn't installed. A thread runs its commands in Git's shell. Install it from git-scm.com, then try again.",
        };
      return {
        command: opts.node,
        args: [opts.adapter],
        env: {
          ...opts.nodeEnv,
          PATH: found.path,
          ...(bash
            ? { CLAUDE_CODE_GIT_BASH_PATH: bash, CLAUDE_CODE_USE_POWERSHELL_TOOL: "0" }
            : {}),
          // The person's own install, not the one bundled in the adapter's SDK.
          CLAUDE_CODE_EXECUTABLE: found.claude,
          // A thread's session: the person's task hooks leave it out of their tasks.
          [THREAD_SESSION_ENV]: "1",
        },
        version: found.version,
      };
    },
    sessionMeta(guard, tools, more) {
      // A command hook is the only kind that crosses ACP (spike, 2026-11-17).
      const hook = { type: "command", ...guard.hook, timeout: 10 };
      return {
        // Appended to Claude Code's own system prompt, not in place of it.
        ...(more?.system ? { systemPrompt: { append: more.system } } : {}),
        claudeCode: {
          options: {
            ...(tools ? { tools: [...tools] } : {}),
            settings: {
              hooks: {
                SessionStart: [{ hooks: [hook] }],
                PreToolUse: [{ matcher: "*", hooks: [hook] }],
              },
              permissions: {
                ...(more?.allow?.length ? { allow: [...more.allow] } : {}),
                // "//abs/path" is the absolute-path form of a permission rule.
                deny: [...new Set([guard.anurDir, ...(guard.anurDirs ?? [])])].flatMap((d) =>
                  ["Read", "Edit", "Write"].map((t) => `${t}(/${ruleDir(d, platform)}/**)`),
                ),
                additionalDirectories: [guard.copies],
              },
            },
          },
        },
      };
    },
  };
}

/**
 * Kiro's step titles ("Read File", "Run Command") as Claude Code's ("Read
 * notes.md", the command itself), from the call's input. Its tool loading
 * and Anur's own tools read as Claude Code's, which Think leaves out of the steps.
 */
export function kiroToolTitle(title: string, input: unknown): string {
  const i = (input ?? {}) as Record<string, unknown>;
  const str = (k: string) => (typeof i[k] === "string" ? i[k] : null);
  if (title.startsWith("@anur/")) return `mcp__anur__${title.slice("@anur/".length)}`;
  if (title === "Tool Load" || title === "Load Resource") return "ToolSearch";
  const file = str("path");
  if (title === "Read File" && file) return `Read ${file}`;
  if (title === "Write File" && file) return `Write ${file}`;
  if (title === "Replace in File" && file) return `Edit ${file}`;
  if (title === "Run Command" && str("command")) return str("command") ?? title;
  if (title === "Fetch URL" && str("url")) return `WebFetch ${str("url") ?? ""}`;
  return title;
}
