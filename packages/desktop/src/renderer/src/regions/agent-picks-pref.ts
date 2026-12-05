import type { SessionOption } from "../../../shared/ipc-contract.ts";
import type { AgentId } from "../../../shared/agents.ts";

/**
 * Each agent's last picks under the Ask box (its mode, model and effort),
 * so a new map or a new chat starts where the person left off, on any page
 * of the app. Before anything is picked, a new chat starts in Auto where the
 * agent offers it (Harshit, 2026-12-05).
 */

const KEY = "anur.agentPicks";

type Kept = Record<string, Record<string, string>>;

function read(storage: Pick<Storage, "getItem">): Kept {
  try {
    const raw = JSON.parse(storage.getItem(KEY) ?? "null") as unknown;
    return raw && typeof raw === "object" ? (raw as Kept) : {};
  } catch {
    return {};
  }
}

export function loadPicks(
  storage: Pick<Storage, "getItem">,
  agent: AgentId,
): Record<string, string> {
  const own = read(storage)[agent];
  return own && typeof own === "object" ? own : {};
}

export function savePick(
  storage: Pick<Storage, "getItem" | "setItem">,
  agent: AgentId,
  id: string,
  value: string,
): void {
  try {
    const all = read(storage);
    storage.setItem(KEY, JSON.stringify({ ...all, [agent]: { ...all[agent], [id]: value } }));
  } catch {
    // The next chat starts from the agent's own choices: a nicety lost, nothing more.
  }
}

/** The agent's menus with the person's last picks set, where each is still offered; Auto before any mode was picked. */
export function withKept(options: SessionOption[], kept: Record<string, string>): SessionOption[] {
  return options.map((o) => {
    const pick = kept[o.id] ?? (o.id === "mode" ? "auto" : undefined);
    return pick !== undefined && pick !== o.current && o.choices.some((c) => c.value === pick)
      ? { ...o, current: pick }
      : o;
  });
}

/** The same, from this app's own storage. */
export const keptFor = (options: SessionOption[], agent: AgentId): SessionOption[] =>
  withKept(options, loadPicks(localStorage, agent));

export const keepPick = (agent: AgentId, id: string, value: string): void => {
  savePick(localStorage, agent, id, value);
};
