/**
 * The agents a thread can run on. A thread belongs to Anur, not to its
 * agent: its section, bundle and every message are kept in `.anur/`, so any
 * agent can take a thread over, rebuilt from its bundle and chat.
 *
 * An agent runs threads only once it passes its own thread check (Context,
 * "Which agents can run threads"): Codex and Gemini CLI wait until their
 * ACP adapters offer deny rules and a hook before tool calls.
 */

export const AGENT_IDS = ["claude-code", "kiro", "codex", "gemini-cli"] as const;
export type AgentId = (typeof AGENT_IDS)[number];

export const DEFAULT_AGENT: AgentId = "claude-code";

/**
 * The one place to show or hide an agent in a release: "available" runs
 * threads and has its switch in Settings → Agents; "soon" is listed there,
 * switched off, as coming; "hidden" isn't shown anywhere. An agent taken
 * out for a version and brought back later changes only this line.
 */
export type Listed = "available" | "soon" | "hidden";

export const AGENTS: Record<
  AgentId,
  {
    name: string;
    listed: Listed;
    why: string | null;
    /** The maker's own page that installs it, offered when it isn't on this computer. */
    install: string | null;
  }
> = {
  "claude-code": {
    name: "Claude Code",
    listed: "available",
    why: null,
    // The page for a first install: its first step is the one line to run, per system.
    install: "https://code.claude.com/docs/en/quickstart",
  },
  kiro: { name: "Kiro", listed: "available", why: null, install: null },
  codex: {
    name: "Codex",
    listed: "soon",
    why: "Not yet: its adapter has no hook before tool calls, so Anur can't keep other threads out.",
    install: null,
  },
  "gemini-cli": {
    name: "Gemini CLI",
    listed: "hidden",
    why: "Not yet: its adapter has no hook before tool calls, so Anur can't keep other threads out.",
    install: null,
  },
};

/** Kiro CLI's minimum: hooks in ~/.kiro/hooks/ run in V3, from 3.0 (spike, 2026-11-19). */
export const KIRO_MIN = "3.0.0";

/** Whether Anur runs threads on this agent in this release. */
export const runsThreads = (id: AgentId) => AGENTS[id].listed === "available";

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
