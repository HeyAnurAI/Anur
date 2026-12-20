import { readAgentPick } from "@anur/core";
import { isAgentId, type AgentId } from "../../shared/agents.ts";

/**
 * Who a plugin's question goes to, from what its panel's `agent` piece kept:
 * that agent and its picked choices, or null for the agent a new chat would
 * run on, as it comes. An agent the person can't ask now (switched off since)
 * is null too. Choices kept with no agent are for the agent a new chat would
 * run on (`agent` null).
 */
export function askAs(
  pick: string | undefined,
  canAsk: (agent: AgentId) => boolean,
): { agent: AgentId | null; picks: { id: string; value: string }[] } | null {
  const read = readAgentPick(pick);
  if (!read) return null;
  if (read.agent === undefined) return { agent: null, picks: read.picks };
  return isAgentId(read.agent) && canAsk(read.agent)
    ? { agent: read.agent, picks: read.picks }
    : null;
}
