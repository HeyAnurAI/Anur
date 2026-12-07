/** What the agents list shows for each agent (34.3), apart from how it draws it. */
import type { AgentInfo } from "@anur/helper/protocol";
import { isAgentId, type AgentId } from "../../desktop/src/shared/agents.ts";
import type { AgentRow } from "../../desktop/src/shared/ipc-contract.ts";
import type { Link } from "./connection.ts";

/** What a row says under its name, and the link to get or update it when there's one. */
export function agentDetail(a: AgentInfo): { text: string; get?: string } {
  if (a.state === "missing") return { text: "Not on this Mac", get: `Get ${a.name}` };
  if (a.state === "old") return { text: `Needs a newer ${a.name}`, get: `Update ${a.name}` };
  if (a.state === "signed-out") return { text: "Not signed in" };
  if (!a.runs) return { text: a.version ? `${a.version} · coming next` : "Coming next" };
  return { text: a.version ?? "Ready" };
}

/** Whether its switch can change now: one Connect runs, found and ready, never the last one on. */
export function canSwitch(a: AgentInfo, agents: readonly AgentInfo[]): boolean {
  if (!a.runs || a.state !== "ready") return false;
  return !(a.on && agents.filter((x) => x.on).length <= 1);
}

/**
 * The agents the shared chat offers (34.5): those Anur Connect can run, each on
 * as Connect keeps it. An older Connect says neither, so its one agent is on.
 */
export function agentRows(link: Link): AgentRow[] {
  if (link.kind !== "on")
    return [
      {
        id: "claude-code",
        name: "Your agent",
        on: false,
        ready: false,
        version: null,
        fix: null,
        install: null,
        soon: false,
      },
    ];
  return link.agents.flatMap((a) => {
    const runs = a.runs ?? a.id === link.agent.id;
    if (!isAgentId(a.id) || !runs) return [];
    const ready = a.state === "ready";
    const on = (a.on ?? a.id === link.agent.id) && ready;
    return [
      {
        id: a.id,
        name: a.name,
        on,
        ready,
        version: a.version ?? null,
        fix: null,
        install: null,
        soon: false,
      },
    ];
  });
}

/** The agent a new chat starts on: Connect's default, else the one it runs. */
export function defaultAgentOf(link: Link): AgentId {
  const id = link.kind === "on" ? (link.start ?? link.agent.id) : "claude-code";
  return isAgentId(id) ? id : "claude-code";
}
