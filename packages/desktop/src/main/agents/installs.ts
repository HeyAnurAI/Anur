import { runsThreads, type AgentId, type ThreadAgent } from "../../shared/agents.ts";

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

/**
 * An agent switched on gets Anur's skill and tools, then the decisions kept
 * for everywhere in its user-level file; switched off, it loses both. `was`
 * is who was on before; `rewire` writes the decisions for who is on now. A
 * switch-on that fails part way takes back whatever it put in, for every
 * agent (2026-12-11), so a refused switch leaves nothing of Anur's behind.
 */
export async function switchAgent(
  d: {
    installs: Installs;
    was: readonly AgentId[];
    rewire: (on: AgentId[]) => Promise<void> | void;
  },
  id: AgentId,
  on: boolean,
): Promise<void> {
  if (!runsThreads(id)) return;
  const install = d.installs[id];
  if (on)
    try {
      await install.add();
    } catch (e) {
      await install.remove().catch(() => undefined);
      throw e;
    }
  else await install.remove();
  await d.rewire(on ? [...new Set([...d.was, id])] : d.was.filter((a) => a !== id));
}
