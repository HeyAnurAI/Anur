/** What the agents list shows for each agent (34.3), apart from how it draws it. */
import type { AgentInfo } from "@anur/helper/protocol";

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
