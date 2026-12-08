/**
 * The agents a thread can run on. A thread belongs to Anur, not to its
 * agent: its section, bundle and every message are kept in `.anur/`, so any
 * agent can take a thread over, rebuilt from its bundle and chat.
 *
 * An agent runs threads only once it passes its own thread check (Context,
 * "Which agents can run threads"): Codex waits for an ACP adapter that runs
 * its hooks, Gemini CLI for its hooks to run over ACP.
 */

export const AGENT_IDS = [
  "claude-code",
  "kiro",
  "grok",
  "copilot",
  "opencode",
  "codex",
  "gemini-cli",
] as const;
export type AgentId = (typeof AGENT_IDS)[number];

export const DEFAULT_AGENT: AgentId = "claude-code";

/**
 * The one place to show or hide an agent in a release: "available" runs
 * threads and has its switch in Settings → Agents; "soon" is listed there,
 * switched off, as coming; "hidden" isn't shown anywhere. An agent taken
 * out for a version and brought back later changes only this line.
 */
export type Listed = "available" | "soon" | "hidden";

export const AGENTS = {
  "claude-code": {
    name: "Claude Code",
    listed: "available",
    why: null,
    // The page for a first install: its first step is the one line to run, per system.
    install: "https://code.claude.com/docs/en/quickstart",
  },
  kiro: { name: "Kiro", listed: "available", why: null, install: null },
  grok: {
    name: "Grok",
    listed: "available",
    why: null,
    install: null,
    autoOnly: true,
    copiesNeverAsk: true,
  },
  copilot: {
    name: "Copilot",
    listed: "available",
    why: null,
    install: null,
    autoOnly: true,
    copiesNeverAsk: true,
  },
  opencode: {
    name: "OpenCode",
    listed: "available",
    why: null,
    install: null,
    copiesNeverAsk: true,
  },
  codex: {
    name: "Codex",
    listed: "soon",
    why: "Not yet: its ACP adapter is too old to run its hooks, so Anur can't keep other threads out.",
    install: null,
  },
  "gemini-cli": {
    name: "Gemini CLI",
    listed: "hidden",
    why: "Not yet: its adapter has no hook before tool calls, so Anur can't keep other threads out.",
    install: null,
  },
} as const satisfies Record<
  AgentId,
  {
    name: string;
    listed: Listed;
    why: string | null;
    /** The maker's own page that installs it, offered when it isn't on this computer. */
    install: string | null;
    /**
     * Its threads always run in its own auto mode, as the picker can't show its modes:
     * its edits land as they're made, with Undo, as in Claude Code's auto (2026-12-08).
     */
    autoOnly?: boolean;
    /**
     * Its edits to a thread's working copies never ask, in any mode: they land only
     * through Anur, with Undo (2026-12-08).
     */
    copiesNeverAsk?: boolean;
  }
>;

/**
 * The agents that run threads in this release. Each must have Anur set up in
 * it when switched on (`main/agents/installs.ts`): an install is keyed by this
 * type, so listing an agent "available" without one doesn't build.
 */
export type ThreadAgent = {
  [K in AgentId]: (typeof AGENTS)[K]["listed"] extends "available" ? K : never;
}[AgentId];

/** Kiro CLI's minimum: hooks in ~/.kiro/hooks/ run in V3, from 3.0 (spike, 2026-11-19). */
export const KIRO_MIN = "3.0.0";

/** Grok Build's minimum: its per-session plugin hooks over ACP were spiked on 2.0.15 (2026-12-07). */
export const GROK_MIN = "2.0.15";

/** GitHub Copilot CLI's minimum: its hooks over ACP were spiked on 1.0.122 (2026-12-08). */
export const COPILOT_MIN = "1.0.122";

/** OpenCode's minimum: its plugin hook over ACP was spiked on 1.19.6 (2026-12-08). */
export const OPENCODE_MIN = "1.19.6";

/** Whether an agent's threads always run in its auto mode. */
export const autoOnly = (id: AgentId): boolean =>
  (AGENTS[id] as { autoOnly?: boolean }).autoOnly === true;

/** Whether an agent's edits to a thread's working copies never ask. */
export const copiesNeverAsk = (id: AgentId): boolean =>
  (AGENTS[id] as { copiesNeverAsk?: boolean }).copiesNeverAsk === true;

/** Whether Anur runs threads on this agent in this release. */
export const runsThreads = (id: AgentId): id is ThreadAgent => AGENTS[id].listed === "available";

export const isAgentId = (v: unknown): v is AgentId =>
  typeof v === "string" && (AGENT_IDS as readonly string[]).includes(v);

/**
 * The preview that holds a person's own unsaved typing that clashed with a
 * change made outside Anur (3.10): it sits among threads' previews, under
 * this name, with no thread behind it.
 */
export const UNSAVED_EDIT = "unsaved";
/** An edit an agent in a terminal made through `anur_propose_preview` (6.6): it lands at once. */
export const TERMINAL_EDIT = "terminal";

/**
 * Claude Code's install on Windows, the line its Quickstart gives first: pasted
 * into PowerShell, it needs no admin rights and keeps itself up to date.
 */
export const CLAUDE_POWERSHELL_INSTALL = "irm https://claude.ai/install.ps1 | iex";
