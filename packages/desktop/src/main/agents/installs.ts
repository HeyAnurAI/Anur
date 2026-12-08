import type { ThreadAgent } from "../../shared/agents.ts";

/**
 * Anur in an agent the person switched on (Settings → Agents): what a terminal's
 * agent needs to reach Anur (its skill and MCP server, and for some a guard),
 * added when switched on, taken out when off, and put back on launch.
 */
export interface AgentInstall {
  add(): Promise<void>;
  remove(): Promise<void>;
  /** On launch, for an agent switched on: put back what no longer matches; returns what it fixed. */
  check(): Promise<string[]>;
}

/**
 * One install for every agent that runs threads. Keyed by `ThreadAgent`, so an
 * agent listed "available" without one is a type error, not a missing /anur.
 */
export type Installs = Readonly<Record<ThreadAgent, AgentInstall>>;
