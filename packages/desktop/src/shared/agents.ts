/**
 * The agents a thread can run on. A thread belongs to Anur, not to its
 * agent: its section, bundle and every message are kept in `.anur/`, so any
 * agent can take a thread over, rebuilt from its bundle and chat.
 *
 * An agent runs threads only once it passes its own thread check (Context,
 * "Which agents can run threads"): Gemini CLI waits for its hooks to run over ACP.
 * Google's Antigravity CLI (`agy`), which runs the same Gemini models, passes it.
 */

export const AGENT_IDS = [
  "claude-code",
  "kiro",
  "grok",
  "copilot",
  "opencode",
  "codex",
  "antigravity",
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

/**
 * Where an agent keeps its own settings on this Mac: `env` when the person set
 * it, else `dir` under their home (or under `$XDG_CONFIG_HOME`, else ~/.config).
 * Nothing of Anur's is written for an agent whose folder isn't there.
 */
export type AgentHome = { env: string | null; under: "home" | "xdg-config"; dir: string };

/**
 * What decisions need from an agent (2026-12-11). Every agent has both, and
 * "none" is a value with its reason, never a missing entry: an agent added to
 * `AGENTS` without them doesn't build.
 */
export type AgentDecisions = {
  /**
   * The user-level instructions file every session of it reads, where the
   * person's "everywhere" decisions go while it's switched on:
   * - "block": Anur's block, between its markers, in the person's own file.
   * - "own": a file of Anur's own, with `head` first, gone with the last decision.
   * `onlyIfExists`: written only into a file the person has; `otherwise`, the
   * agent whose file it reads without one.
   */
  everywhere:
    | {
        home: AgentHome;
        file: string;
        kind: "block" | "own";
        head?: string;
        onlyIfExists?: true;
        otherwise?: AgentId;
      }
    | { none: string };
  /**
   * How a terminal's agent records a decision: "installed" is Anur's `anur`
   * skill and MCP server, put in when switched on (`main/agents/installs.ts`).
   */
  tools: "installed" | { none: string };
};

const CLAUDE_HOME: AgentHome = { env: "CLAUDE_CONFIG_DIR", under: "home", dir: ".claude" };

export const AGENTS = {
  "claude-code": {
    name: "Claude Code",
    listed: "available",
    why: null,
    // The page for a first install: its first step is the one line to run, per system.
    install: "https://code.claude.com/docs/en/quickstart",
    decisions: {
      // The markers kept from before 2026-12-11 are the team's; both kinds read the same.
      everywhere: { home: CLAUDE_HOME, file: "CLAUDE.md", kind: "block" },
      tools: "installed",
    },
  },
  kiro: {
    name: "Kiro",
    listed: "available",
    why: null,
    install: null,
    decisions: {
      // A global steering file, always included.
      everywhere: {
        home: { env: null, under: "home", dir: ".kiro" },
        file: "steering/anur-decisions.md",
        kind: "own",
        head: "---\ninclusion: always\n---\n\n",
      },
      tools: "installed",
    },
  },
  grok: {
    name: "Grok",
    listed: "available",
    why: null,
    install: null,
    autoOnly: true,
    copiesNeverAsk: true,
    decisions: {
      // Every `*.md` in `$GROK_HOME/rules/` loads as a global rule (its own docs; `grok inspect`, 2.0.15).
      everywhere: {
        home: { env: "GROK_HOME", under: "home", dir: ".grok" },
        file: "rules/anur-decisions.md",
        kind: "own",
      },
      tools: "installed",
    },
  },
  copilot: {
    name: "Copilot",
    listed: "available",
    why: null,
    install: null,
    autoOnly: true,
    copiesNeverAsk: true,
    decisions: {
      everywhere: {
        home: { env: "COPILOT_HOME", under: "home", dir: ".copilot" },
        file: "copilot-instructions.md",
        kind: "block",
      },
      tools: "installed",
    },
  },
  opencode: {
    name: "OpenCode",
    listed: "available",
    why: null,
    install: null,
    copiesNeverAsk: true,
    decisions: {
      // Without its own AGENTS.md it reads Claude Code's; making one would stop that.
      everywhere: {
        home: { env: null, under: "xdg-config", dir: "opencode" },
        file: "AGENTS.md",
        kind: "block",
        onlyIfExists: true,
        otherwise: "claude-code",
      },
      tools: "installed",
    },
  },
  codex: {
    name: "Codex",
    listed: "available",
    why: null,
    install: null,
    // Its hook changes a call only while allowing it, so a working copy can't be left to ask.
    copiesNeverAsk: true,
    decisions: {
      everywhere: {
        home: { env: "CODEX_HOME", under: "home", dir: ".codex" },
        file: "AGENTS.md",
        kind: "block",
      },
      tools: "installed",
    },
  },
  antigravity: {
    // Shown by the name of its models, which people know it by (Harshit, 2026-12-24).
    name: "Gemini",
    listed: "available",
    why: null,
    install: null,
    // Its hook is told no mode, and changes a call only while allowing it.
    copiesNeverAsk: true,
    decisions: {
      // A rule in Anur's own plugin, always on (agy 1.6.4's own docs; spike, 2026-12-24).
      everywhere: {
        home: { env: null, under: "home", dir: ".gemini" },
        file: "config/plugins/anur/rules/anur-decisions.md",
        kind: "own",
        head: "---\ntrigger: always_on\n---\n\n",
      },
      tools: "installed",
    },
  },
  "gemini-cli": {
    name: "Gemini CLI",
    listed: "hidden",
    why: "Not yet: its adapter has no hook before tool calls, so Anur can't keep other threads out.",
    install: null,
    decisions: {
      everywhere: {
        home: { env: null, under: "home", dir: ".gemini" },
        file: "GEMINI.md",
        kind: "block",
      },
      tools: { none: "It can't be switched on yet, so Anur installs nothing into it." },
    },
  },
} as const satisfies Record<AgentId, AgentEntry>;

/** One agent's entry in `AGENTS`. */
export type AgentEntry = {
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
  decisions: AgentDecisions;
};

/** What decisions need from an agent, whatever its entry's literal type. */
export const decisionsOf = (id: AgentId): AgentDecisions => AGENTS[id].decisions;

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

/**
 * Codex's minimum: its hooks in its start-up flags, trusted there, were spiked on
 * 0.174.0 through codex-acp 2.16.1 (2026-12-22).
 */
export const CODEX_MIN = "0.174.0";

/**
 * Antigravity CLI's minimum: its plugin hooks over ACP, which refuse a call and
 * change one, were spiked on 1.6.4 (2026-12-24).
 */
export const AGY_MIN = "1.6.4";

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
