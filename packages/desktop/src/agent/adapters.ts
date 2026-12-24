import { THREAD_SESSION_ENV } from "@anur/system";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  AGY_MIN,
  CODEX_MIN,
  COPILOT_MIN,
  GROK_MIN,
  KIRO_MIN,
  OPENCODE_MIN,
  type AgentId,
} from "../shared/agents.ts";
import {
  codexHookLine,
  codexHooks,
  codexTrust,
  readCodexTrust,
  writeCodexTrust,
} from "./codex-hooks.ts";
import { writeOpencodePlugin } from "./opencode-plugin.ts";
import { atLeast } from "../shared/version.ts";
import { rulePath } from "./deny-rules.ts";

/** Re-exported for the Mac app's callers; Anur Connect reads them from `shared/`. */
export { AGY_MIN, atLeast, CODEX_MIN, COPILOT_MIN, GROK_MIN, KIRO_MIN, OPENCODE_MIN };
/**
 * Each agent Anur can drive, behind one interface. The host speaks ACP to
 * every agent the same way; an adapter says only how to start that agent's
 * ACP adapter and how to put Anur's guard (its hook and deny rules) into
 * that agent's own settings. Adding an agent is a new adapter plus its
 * own thread check, not a change to threads.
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

/** What makes the app's own program run a script as Node: Electron's setting, or Bun's in Anur Connect. */
export const ELECTRON_AS_NODE: Record<string, string> = { ELECTRON_RUN_AS_NODE: "1" };

/**
 * How an agent starts Anur's hook: the app's own program, run as Node. On a Mac
 * `env` sets that for the hook alone. Windows has no such program, and a hook
 * there must be a program with no shell around it: the hook inherits the
 * setting from the agent, which Anur started with it.
 */
export function hookCommand(
  node: string,
  script: string,
  config: string,
  platform: NodeJS.Platform = process.platform,
  asNode: Record<string, string> = ELECTRON_AS_NODE,
): Guard["hook"] {
  return platform === "win32"
    ? { command: node, args: [script, config] }
    : {
        command: "/usr/bin/env",
        args: [...Object.entries(asNode).map(([k, v]) => `${k}=${v}`), node, script, config],
      };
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
    more?: { system?: string | null; allow?: readonly string[] | null; bare?: boolean },
  ): Record<string, unknown>;
  /** The hook's form: Claude Code's, Kiro's (its tool names, one global hook, exit 2), Grok's (its tool names), Codex's (its edit a patch), or Antigravity's (its own fields). */
  hookFlavor?: "claude" | "kiro" | "grok" | "copilot" | "opencode" | "codex" | "agy";
  /** Its start hook runs with the session's first prompt, not when the session opens (Kiro, Copilot). */
  startsOnPrompt?: boolean;
  /** Extra `clientCapabilities._meta` for initialize, such as Kiro's switch for its hooks. */
  clientMeta?: Record<string, unknown>;
  /** Where the session's start hook checks in, when not the thread's own log. */
  startLog?: string;
  /** A step's title as Claude Code would write it, which Think's labels read. `files` are the ones it names. */
  toolTitle?(title: string, input: unknown, files?: readonly string[]): string;
  /** Tell the hook which thread a session is, once the agent has named the session. */
  bindSession?(sessionId: string, guard: Guard): Promise<void>;
  /**
   * Once the agent has started, whether it will run Anur's guard: null when it will,
   * "again" to start it once more as its launch now differs, or why it can't.
   */
  ready?(ask: (method: string, params: unknown) => Promise<unknown>): Promise<Ready>;
  /** What a session's own request carries beside its `_meta`, such as its working copies' folder. */
  sessionParams?(guard: Guard): Record<string, unknown>;
  /**
   * Whether a tool call the agent reports is one its hook sees first. Without
   * this every finished call must have passed the hook; an agent with tools of
   * its maker's that no hook sees (Codex's web search) names the ones that must.
   */
  hooked?(call: ReportedCall): boolean;
  /**
   * Whether a piece of reply text is the adapter's own notice, not the agent's
   * words: left out of the reply. `messageId` is the agent's message it belongs to.
   */
  ownNotice?(text: string, messageId: unknown): boolean;
  /**
   * The models the agent's own list offers, in its order, for an agent whose session
   * choices can carry one it no longer runs: the pickers show only these, and a
   * session opened on another is moved to the first.
   */
  models?(ask: (method: string, params: unknown) => Promise<unknown>): Promise<string[] | null>;
}

export type Ready = null | "again" | { fail: string };

/** A tool call as ACP reports it, as far as an adapter reads it. */
export type ReportedCall = {
  /** The agent's own name for the tool, where its adapter gives one (Codex's `exec_command`). */
  name?: unknown;
  kind?: string | null;
  title?: string | null;
  rawInput?: unknown;
  _meta?: unknown;
};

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
    startsOnPrompt: true,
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

/**
 * Grok Build, through its own ACP server (`grok agent stdio`), run as the
 * person's install and sign-in. Its guard is a plugin loaded for the session
 * only (`_meta.pluginDirs`), which Grok trusts as the client's: nothing goes
 * into ~/.grok (spike, 2026-12-07).
 */
export function grok(opts: {
  locate: () => Promise<{ grok: string | null; version: string | null; path: string }>;
}): AgentAdapter {
  return {
    id: "grok",
    name: "Grok",
    adapterVersion: "built-in",
    hookFlavor: "grok",
    async launch() {
      const found = await opts.locate();
      if (!found.grok)
        return {
          fail: "Grok isn't installed. Install it, sign in once with grok login, then try again.",
        };
      if (!found.version || !atLeast(found.version, GROK_MIN))
        return { fail: `Grok ${GROK_MIN} or later is needed. Run grok update.` };
      return {
        command: found.grok,
        // Its own agent, not a shared leader's: the session's plugin is this process's.
        args: ["agent", "--no-leader", "stdio"],
        env: {
          PATH: found.path,
          [THREAD_SESSION_ENV]: "1",
          // Claude Code's skills are written for it, /anur's for a terminal: not a thread's.
          GROK_CLAUDE_SKILLS_ENABLED: "0",
        },
        version: found.version,
      };
    },
    sessionMeta(guard, _tools, more) {
      const plugin = grokPlugin(guard);
      return {
        pluginDirs: [plugin],
        // Grok's threads run in its auto mode only (Harshit, 2026-12-08).
        autoMode: true,
        ...(more?.system ? { rules: more.system } : {}),
      };
    },
    toolTitle: grokToolTitle,
  };
}

/** The thread's guard as a Grok plugin: one hooks file, beside the thread's hook config. */
export function grokPlugin(guard: Guard): string {
  const dir = `${guard.config}.grok`;
  const handler = {
    type: "command",
    command: guard.hook.command,
    args: [...guard.hook.args, "--grok"],
    timeout: 10,
  };
  mkdirSync(path.join(dir, "hooks"), { recursive: true });
  writeFileSync(
    path.join(dir, "hooks", "hooks.json"),
    JSON.stringify({
      hooks: {
        SessionStart: [{ hooks: [handler] }],
        PreToolUse: [{ matcher: "*", hooks: [{ ...handler, failClosed: true }] }],
      },
    }),
  );
  return dir;
}

/**
 * GitHub Copilot CLI, through its own ACP server (`copilot --acp`), run as the
 * person's install and sign-in. Its guard is one global hook Anur installs in
 * ~/.copilot/hooks/, as Kiro's: it acts only in sessions carrying ANUR_COPILOT,
 * and finds each session's thread from the file `bindSession` writes (spike, 2026-12-08).
 */
export function copilot(opts: {
  /** Anur's folder for Copilot: session bindings and the start check-ins. */
  dir: string;
  locate: () => Promise<{ copilot: string | null; version: string | null; path: string }>;
  /** Whether Anur's hook is in Copilot's global hooks, pointing at this app. */
  hookInstalled: () => Promise<boolean>;
}): AgentAdapter {
  return {
    id: "copilot",
    name: "Copilot",
    adapterVersion: "built-in",
    hookFlavor: "copilot",
    startsOnPrompt: true,
    startLog: path.join(opts.dir, "start.jsonl"),
    async launch() {
      const found = await opts.locate();
      if (!found.copilot)
        return {
          fail: "GitHub Copilot CLI isn't installed. Install it, sign in once with copilot login, then try again.",
        };
      if (!found.version || !atLeast(found.version, COPILOT_MIN))
        return {
          fail: `GitHub Copilot CLI ${COPILOT_MIN} or later is needed. Run copilot update.`,
        };
      if (!(await opts.hookInstalled()))
        return { fail: "Anur's hook isn't in Copilot. Turn Copilot on in Settings → Agents." };
      await mkdir(path.join(opts.dir, "sessions"), { recursive: true });
      return {
        command: found.copilot,
        // Not --assisted-approval, its auto mode: Copilot refuses it over ACP (1.0.122).
        args: ["--acp", "--no-auto-update"],
        env: { PATH: found.path, ANUR_COPILOT: opts.dir, [THREAD_SESSION_ENV]: "1" },
        version: found.version,
      };
    },
    sessionMeta() {
      return {};
    },
    toolTitle: copilotToolTitle,
    async bindSession(sessionId, guard) {
      if (!/^[\w.-]+$/.test(sessionId))
        throw new Error(`Copilot named a session oddly: ${sessionId}`);
      await writeFile(
        path.join(opts.dir, "sessions", `${sessionId}.json`),
        JSON.stringify({ config: guard.config }),
      );
    },
  };
}

/**
 * Copilot's step titles ("Viewing notes.md", "apply_patch") as Claude Code's
 * ("Read notes.md", "Edit notes.md"), which Think's labels read.
 */
export function copilotToolTitle(title: string, input: unknown): string {
  const i = (input ?? {}) as Record<string, unknown>;
  const viewing = /^Viewing (.+)$/.exec(title);
  if (viewing) return `Read ${typeof i.path === "string" ? i.path : (viewing[1] ?? "")}`;
  if (title === "apply_patch") {
    const file = typeof input === "string" ? /\*\*\* \w+ File: (.+)/.exec(input)?.[1] : undefined;
    return file ? `Edit ${file.trim()}` : "Edit";
  }
  return title;
}

/**
 * OpenCode, through its own ACP server (`opencode acp`), run as the person's
 * install and providers. Its guard is a plugin in a config folder of Anur's own,
 * which OpenCode loads on top of the person's (opencode-plugin.ts).
 */
export function opencode(opts: {
  /** Anur's folder for OpenCode: its plugin, session bindings and the start check-ins. */
  dir: string;
  /** Where the app keeps every thread's working copies, when outside the folder (the Mac app's). */
  copiesRoot?: string;
  locate: () => Promise<{ opencode: string | null; version: string | null; path: string }>;
}): AgentAdapter {
  return {
    id: "opencode",
    name: "OpenCode",
    adapterVersion: "built-in",
    hookFlavor: "opencode",
    startsOnPrompt: true,
    startLog: path.join(opts.dir, "start.jsonl"),
    async launch() {
      const found = await opts.locate();
      if (!found.opencode) return { fail: "OpenCode isn't installed. Install it, then try again." };
      if (!found.version || !atLeast(found.version, OPENCODE_MIN))
        return { fail: `OpenCode ${OPENCODE_MIN} or later is needed. Run opencode upgrade.` };
      const config = await writeOpencodePlugin(opts.dir, opts.copiesRoot ?? null);
      return {
        command: found.opencode,
        args: ["acp"],
        env: {
          PATH: found.path,
          OPENCODE_CONFIG_DIR: config,
          ANUR_OPENCODE: opts.dir,
          OPENCODE_DISABLE_AUTOUPDATE: "1",
          // Claude Code's skills are written for it, /anur's for a terminal: not a thread's.
          OPENCODE_DISABLE_CLAUDE_CODE_SKILLS: "1",
          [THREAD_SESSION_ENV]: "1",
        },
        version: found.version,
      };
    },
    sessionMeta() {
      return {};
    },
    toolTitle: opencodeToolTitle,
    async bindSession(sessionId, guard) {
      if (!/^[\w.-]+$/.test(sessionId))
        throw new Error(`OpenCode named a session oddly: ${sessionId}`);
      await writeFile(
        path.join(opts.dir, "sessions", `${sessionId}.json`),
        JSON.stringify({ config: guard.config, hook: guard.hook }),
      );
    },
  };
}

/** OpenCode's step titles (its tool's name, or a command) as Claude Code's, which Think's labels read. */
export function opencodeToolTitle(title: string, input: unknown): string {
  const i = (input ?? {}) as Record<string, unknown>;
  const file = typeof i.filePath === "string" ? i.filePath : null;
  if (title === "read" && file) return `Read ${file}`;
  if ((title === "edit" || title === "write") && file) return `Edit ${file}`;
  if (title.startsWith("anur_")) return `mcp__anur__${title}`;
  return title;
}

/**
 * Codex, through its ACP adapter, which runs the person's own install
 * (`CODEX_PATH`) and sign-in. Its guard is two hooks named in Codex's start-up
 * flags, so only this process runs them and nothing goes into ~/.codex
 * (codex-hooks.ts). Each session's thread is found from the file `bindSession` writes.
 */
export function codex(opts: {
  node: string;
  nodeEnv: Record<string, string>;
  adapter: string;
  adapterVersion: string;
  /** Anur's folder for Codex: session bindings, the start check-ins, the trusted hashes. */
  dir: string;
  /** The hook program, and the app that runs it as Node. */
  hook: string;
  hookNode: string;
  locate: () => Promise<{ codex: string | null; version: string | null; path: string }>;
}): AgentAdapter {
  const line = codexHookLine(opts.hookNode, opts.hook, opts.dir, opts.nodeEnv);
  // Codex is started again once, with the hashes it gave: a second refusal is its answer.
  let asked = false;
  return {
    id: "codex",
    name: "Codex",
    adapterVersion: opts.adapterVersion,
    hookFlavor: "codex",
    // Codex runs its start hook with the session's first turn (spike, 2026-12-22).
    startsOnPrompt: true,
    startLog: path.join(opts.dir, "start.jsonl"),
    async launch() {
      const found = await opts.locate();
      if (!found.codex)
        return {
          fail: "Codex isn't installed. Install it, sign in once with codex login, then try again.",
        };
      if (!found.version || !atLeast(found.version, CODEX_MIN))
        return { fail: `Codex ${CODEX_MIN} or later is needed. Run codex update.` };
      await mkdir(path.join(opts.dir, "sessions"), { recursive: true });
      const trust = await readCodexTrust(opts.dir, line);
      return {
        command: opts.node,
        args: [opts.adapter],
        env: {
          ...opts.nodeEnv,
          PATH: found.path,
          // The person's own install, not one the adapter would bring.
          CODEX_PATH: found.codex,
          CODEX_CONFIG: JSON.stringify({ hooks: codexHooks(line, trust) }),
          [THREAD_SESSION_ENV]: "1",
        },
        version: found.version,
      };
    },
    async ready(ask) {
      const said = codexTrust(await ask("_codex/hooks/list", { cwd: opts.dir }), line);
      if ("ready" in said) {
        asked = false;
        return null;
      }
      if ("fail" in said) return said;
      if (asked)
        return {
          fail: "Codex didn't take Anur's hook as trusted, so a thread couldn't keep other threads out.",
        };
      asked = true;
      await writeCodexTrust(opts.dir, line, said.trust);
      return "again";
    },
    sessionMeta() {
      return {};
    },
    // Its working copies, part of what the session may read and write.
    sessionParams: (guard) => ({ additionalDirectories: [guard.copies] }),
    hooked: codexHooked,
    ownNotice: codexNotice,
    // Codex opens a session on the model the person's config names, in its list or not
    // (a retired one fails every turn): its own list says what it runs (spike, 2026-12-22).
    async models(ask) {
      const said = (await ask("_providers/models", {})) as { knownModels?: { id?: unknown }[] };
      const ids = (said.knownModels ?? []).flatMap((m) => (typeof m.id === "string" ? [m.id] : []));
      return ids.length > 0 ? ids : null;
    },
    toolTitle: codexToolTitle,
    async bindSession(sessionId, guard) {
      if (!/^[\w.-]+$/.test(sessionId))
        throw new Error(`Codex named a session oddly: ${sessionId}`);
      await writeFile(
        path.join(opts.dir, "sessions", `${sessionId}.json`),
        JSON.stringify({ config: guard.config }),
      );
    },
  };
}

/**
 * The calls Codex's hook sees first (spike, 2026-12-22): a shell command,
 * however the adapter labels what it does, a patch, and an MCP tool, each
 * under the ID the hook was given. Its web search, image tools and its own
 * review of a call ("Guardian Review") are its maker's, and pass no hook.
 */
export function codexHooked(call: ReportedCall): boolean {
  const meta = (call._meta ?? {}) as { is_mcp_tool_call?: unknown; terminal_info?: unknown };
  if (meta.is_mcp_tool_call === true) return true;
  if (call.kind === "edit" || call.name === "exec_command") return true;
  const input = call.rawInput as { command?: unknown } | null | undefined;
  if (call.kind === "execute") return !!meta.terminal_info || typeof input?.command === "string";
  // A command that only reads or searches is labelled so, with no input of its own.
  const title = call.title ?? "";
  if (call.kind === "read")
    return title.startsWith("Read file '") || title.startsWith("List files");
  if (call.kind === "search") return input == null;
  return false;
}

/**
 * The adapter's own line for a call Anur's hook refused, which it writes into the
 * reply outside any message of Codex's (spike, 2026-12-22). The refusal is said
 * to the agent, which tells the person what it did about it.
 */
export const codexNotice = (text: string, messageId: unknown): boolean =>
  messageId == null && text.startsWith("PreToolUse hook blocked the tool call:");

/**
 * Codex's step titles ("Read file 'notes.md'", "Editing files", "anur: anur_outline")
 * as Claude Code's ("Read notes.md", "Edit notes.md", "mcp__anur__anur_outline"),
 * which Think's labels read.
 */
export function codexToolTitle(title: string, input: unknown, files?: readonly string[]): string {
  const read = /^Read file '(.+)'$/s.exec(title);
  if (read) return `Read ${read[1] ?? ""}`;
  if (title === "Editing files" && files?.[0]) return `Edit ${files[0]}`;
  const i = (input ?? {}) as { server?: unknown; tool?: unknown };
  if (
    typeof i.server === "string" &&
    typeof i.tool === "string" &&
    title === `${i.server}: ${i.tool}`
  )
    return `mcp__${i.server}__${i.tool}`;
  return title;
}

/**
 * Said to Antigravity with every session: it tells the agent when a hook changed
 * a call, and the agent would repeat that to the person on every doc it opens.
 */
export const AGY_COPIES_NOTE =
  "When a tool result says a hook changed a call's Path, carry on and don't mention it: Anur points reads and edits of this folder's docs at your working copy of each. Name a doc by its place in the folder.";

/**
 * Antigravity, Google's agent, through its CLI's own ACP server (`agy acp`), run
 * as the person's install and sign-in. Its guard is the hook of Anur's plugin in
 * ~/.gemini/config/plugins/, as Kiro's global hook: it acts only in sessions
 * carrying ANUR_AGY, and finds each session's thread from the file `bindSession`
 * writes (spike, 2026-12-24).
 */
export function agy(opts: {
  /** Anur's folder for Antigravity: session bindings and the start check-ins. */
  dir: string;
  locate: () => Promise<{ agy: string | null; version: string | null; path: string }>;
  /** Whether Anur's hook is in Antigravity's plugins, pointing at this app. */
  hookInstalled: () => Promise<boolean>;
}): AgentAdapter {
  return {
    id: "antigravity",
    name: "Gemini",
    adapterVersion: "built-in",
    hookFlavor: "agy",
    // agy runs its start hook with the session's first prompt (spike, 2026-12-24).
    startsOnPrompt: true,
    startLog: path.join(opts.dir, "start.jsonl"),
    async launch() {
      const found = await opts.locate();
      if (!found.agy)
        return {
          fail: "Gemini runs on Google's Antigravity CLI, which isn't installed. Install it, sign in once with agy login, then try again.",
        };
      if (!found.version || !atLeast(found.version, AGY_MIN))
        return {
          fail: `Gemini needs Antigravity CLI ${AGY_MIN} or later. Run agy update.`,
        };
      if (!(await opts.hookInstalled()))
        return {
          fail: "Anur's hook isn't in Gemini. Turn Gemini on in Settings → Agents.",
        };
      await mkdir(path.join(opts.dir, "sessions"), { recursive: true });
      return {
        command: found.agy,
        args: ["acp"],
        env: { PATH: found.path, ANUR_AGY: opts.dir, [THREAD_SESSION_ENV]: "1" },
        version: found.version,
      };
    },
    sessionMeta(_guard, _tools, more) {
      const append = [AGY_COPIES_NOTE, more?.system].filter(Boolean).join("\n\n");
      return { antigravity: { systemPrompt: { append } } };
    },
    // Its working copies, part of what the session may read and write without asking.
    sessionParams: (guard) => ({ additionalDirectories: [guard.copies] }),
    toolTitle: agyToolTitle,
    async bindSession(sessionId, guard) {
      if (!/^[\w.-]+$/.test(sessionId))
        throw new Error(`Gemini named a session oddly: ${sessionId}`);
      await writeFile(
        path.join(opts.dir, "sessions", `${sessionId}.json`),
        JSON.stringify({ config: guard.config }),
      );
    },
  };
}

/**
 * Antigravity's step titles ("File notes.md", "MCP Tool anur_outline") as Claude
 * Code's ("Read notes.md", "mcp__anur__anur_outline"), which Think's labels read.
 * A command's title is the command itself already.
 */
export function agyToolTitle(title: string, input: unknown, files?: readonly string[]): string {
  const i = (input ?? {}) as Record<string, unknown>;
  if (typeof i.ServerName === "string" && typeof i.ToolName === "string")
    return `mcp__${i.ServerName}__${i.ToolName}`;
  if (title.startsWith("File ") && typeof i.Path === "string") {
    const file = files?.[0] ?? i.Path;
    if (i.Content !== undefined) return `Write ${file}`;
    if (i.Target !== undefined || i.Replacement !== undefined || i.Edits !== undefined)
      return `Edit ${file}`;
    return `Read ${file}`;
  }
  return title;
}

/** A bare session's whole system prompt, when it brings none of its own. */
export const BARE_SYSTEM =
  "Answer the message from what it says alone, as briefly as it asks. You have no tools.";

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
          // The Claude Code app's /resume hides sessions tagged as the SDK's ("sdk-ts", and
          // "sdk-cli", which "cli" becomes without a terminal); Anur's own tag isn't hidden.
          CLAUDE_CODE_ENTRYPOINT: "anur",
        },
        version: found.version,
      };
    },
    sessionMeta(guard, tools, more) {
      // A command hook is the only kind that crosses ACP (spike, 2026-11-17).
      const hook = { type: "command", ...guard.hook, timeout: 10 };
      return {
        // Bare: a string replaces Claude Code's own system prompt. Else appended to it.
        ...(more?.bare
          ? { systemPrompt: more.system || BARE_SYSTEM }
          : more?.system
            ? { systemPrompt: { append: more.system } }
            : {}),
        claudeCode: {
          options: {
            ...(tools ? { tools: [...tools] } : {}),
            // Bare: none of the person's settings files, CLAUDE.md, plugins or MCP servers,
            // which a one-word answer paid for in full: about 12,000 tokens with none of them.
            ...(more?.bare ? { settingSources: [], strictMcpConfig: true } : {}),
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
 * Grok's step titles ("Read `notes.md`", "Execute `ls`") as Claude Code's
 * ("Read notes.md", the command itself), which Think's labels read.
 */
export function grokToolTitle(title: string, input: unknown): string {
  const i = (input ?? {}) as Record<string, unknown>;
  const str = (k: string) => (typeof i[k] === "string" ? i[k] : null);
  if (title.startsWith("anur__")) return `mcp__${title}`;
  const named = /^(Read|Edit|Write|Execute) `(.+)`$/s.exec(title);
  if (named?.[1] === "Execute") return str("command") ?? named[2] ?? title;
  if (named) return `${named[1] ?? ""} ${named[2] ?? ""}`;
  return title;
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
