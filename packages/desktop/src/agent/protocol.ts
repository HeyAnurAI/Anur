import type { AgentCommand } from "@anur/core";
import type { AgentId } from "../shared/agents.ts";
import type { Guard } from "./adapters.ts";

/**
 * Messages between main and the agent host (Architecture, "Processes").
 * The host runs in its own utilityProcess, so a slow agent never freezes
 * the app; main only routes these to and from the thread's window.
 */

/** Everything the host needs to run one thread's session. */
export type SessionSpec = {
  thread: string;
  /** The agent the thread runs on now. */
  agent: AgentId;
  /** The agent's working folder: the opened folder. */
  cwd: string;
  /** Anur's guard, which the agent's adapter puts into that agent's own settings. */
  guard: Guard;
  /** The agent session to resume; null starts a new one. */
  resume: string | null;
  /** The hook's log for this thread, read for the thread check (3.2). */
  hookLog: string;
  /**
   * Anur's MCP server for this session: one the agent starts, with its token
   * (3.12), or one already listening, by URL, as Anur Connect serves the
   * map's tools on loopback (34.10).
   */
  mcp:
    | { command: string; args: string[]; env: { name: string; value: string }[] }
    | { url: string; headers: { name: string; value: string }[] }
    | null;
  /** The agent's own tools this session may use; left out for all of them. */
  tools?: readonly string[] | null;
  /** Instructions added to the agent's own system prompt, as Anur Connect gives the map's (34.11). */
  system?: string | null;
  /** Tools that never ask the person first, such as the map's own, which ⌘Z takes back (34.11). */
  allow?: readonly string[] | null;
  /**
   * A one-off question Anur asks, such as a chat's name: answered from the prompt alone,
   * without the person's settings, CLAUDE.md, plugins or MCP servers, and with `system`
   * in place of the agent's own system prompt. Anur's hook still runs.
   */
  bare?: boolean;
};

/** A choice the agent offers for its session, such as its mode or its model (3.5). */
export type SessionOption = {
  id: string;
  name: string;
  current: string;
  choices: { value: string; name: string; description: string | null }[];
};

export type ToMain =
  | {
      type: "status";
      id: AgentId;
      connected: boolean;
      reason: string | null;
      agent: AgentVersions | null;
    }
  | {
      type: "session";
      thread: string;
      session: string;
      agent: AgentId;
      event: "started" | "resumed";
    }
  | { type: "options"; thread: string; options: SessionOption[] }
  /** Whether the agent is signed in, and the sign-ins its adapter offers (3.16). */
  | { type: "auth"; agent: AgentId; auth: AgentAuth }
  /** A sign-in under way: the page to finish it on, once the agent prints it. */
  | {
      type: "sign-in";
      agent: AgentId;
      phase: "waiting" | "failed";
      url: string | null;
      message: string | null;
    }
  /**
   * An agent's choices, read from a throwaway session: for a thread that has
   * none yet. With a request, they answer that probe, its picks applied.
   */
  | { type: "agent-options"; agent: AgentId; options: SessionOption[]; request?: string }
  /** Its MCP servers' states, as a throwaway session reads them (38.26). */
  | { type: "agent-tools"; agent: AgentId; tools: ToolState[]; request: string }
  /** The commands and skills an agent offers in a folder; with a request, they answer that ask. */
  | {
      type: "agent-commands";
      agent: AgentId;
      cwd: string;
      commands: AgentCommand[];
      request?: string;
    }
  | { type: "text"; thread: string; turn: string; text: string }
  | {
      type: "tool";
      thread: string;
      turn: string;
      toolUse: string;
      title: string;
      kind: string | null;
      status: "pending" | "in_progress" | "completed" | "failed";
      input: unknown;
      /** The agent's own name for the tool, such as "Read" or "WebFetch", when it gave one (4.3). */
      name?: string | null;
      /** What the tool returned, once it finished (4.3). */
      output?: unknown;
    }
  /** A file still being written: its text so far, cut at a whole line; `adds` when it's added to the file's end. */
  | {
      type: "draft";
      thread: string;
      turn: string;
      toolUse: string;
      path: string;
      text: string;
      adds: boolean;
    }
  /** A DRAFTED call's input so far: its finished strings and the items of its list. */
  | {
      type: "draft-call";
      thread: string;
      turn: string;
      toolUse: string;
      tool: string;
      args: Record<string, unknown>;
    }
  | {
      type: "permission";
      thread: string;
      request: string;
      title: string;
      options: { id: string; name: string; kind: string }[];
      /** The plan the agent asks to carry out, when it leaves its plan mode (15.2). */
      plan?: string | null;
    }
  | {
      type: "turn-end";
      thread: string;
      turn: string;
      stopReason: string;
      usage: { input: number; output: number; cacheRead: number; cacheWrite: number } | null;
    }
  | { type: "error"; thread: string; turn: string | null; message: string }
  /** The session's context in use and its model's window, as the agent reports them (4.9). */
  | { type: "context"; thread: string; turn: string; used: number; size: number }
  /** The agent compacted the session's context: what it was given may be summarised away. */
  | { type: "compacted"; thread: string; turn: string }
  /** How many sessions are live in the agents now (13.4). */
  | { type: "sessions"; live: number };

export type ToHost =
  | { type: "connect"; agent: AgentId }
  /**
   * Read the agent's choices. With picks, they're set first, in order (a model
   * can bring its own efforts); the answer names the request.
   */
  | {
      type: "probe";
      agent: AgentId;
      cwd: string;
      picks?: { id: string; value: string }[];
      request?: string;
    }
  /** Read the agent's MCP servers' states (38.26); the answer names the request. */
  | { type: "tools"; agent: AgentId; cwd: string; request: string }
  /** Read the commands and skills the agent offers in a folder; the answer names the request. */
  | { type: "commands"; agent: AgentId; cwd: string; request: string }
  | { type: "auth"; agent: AgentId }
  | { type: "sign-in"; agent: AgentId; method: string }
  | { type: "sign-in-cancel"; agent: AgentId }
  | {
      type: "prompt";
      spec: SessionSpec;
      turn: string;
      /** The message; with `command`, what the agent is told before it, or nothing. */
      text: string;
      /** One of the agent's own commands or skills to run, by what runs it. */
      command?: { invoke: string; input: string };
    }
  | { type: "cancel"; thread: string }
  | { type: "permission"; request: string; option: string | null }
  | { type: "option"; thread: string; id: string; value: string }
  | { type: "close"; thread: string }
  /** How many sessions may stay live before idle ones close (13.3). */
  | { type: "limit"; max: number }
  /** Open a session ahead, for the next thread: the click then skips the session's start. */
  | { type: "warm"; spec: SessionSpec };

export type AgentVersions = { agent: string; adapter: string };

export type AgentAuth = {
  state: "authenticated" | "unauthenticated" | "unknown";
  /** Who is signed in, as the agent names it, such as an email or "Claude Max". */
  account: string | null;
  /** The sign-ins the agent's adapter offers, each run by Anur without a terminal. */
  methods: { id: string; name: string; description: string | null }[];
};

/** An MCP server the agent has, and whether a run could use it now (38.26). */
export type ToolState = { name: string; state: "ready" | "sign-in" | "failed" | "starting" };
