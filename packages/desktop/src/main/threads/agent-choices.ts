import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { isAgentId, type AgentId } from "../../shared/agents.ts";
import type { SessionOption } from "../../agent/protocol.ts";
import { writeFileAtomic } from "../../vault/anur-folder.ts";

/** A model menu of one choice at most: the agent hadn't listed its models yet (Kiro's lone "Auto"). */
export const lone = (options: readonly SessionOption[]) =>
  (options.find((o) => o.id === "model")?.choices.length ?? 2) <= 1;

/**
 * Whether choices just reported should replace those known: not when they name a lone
 * model and a list is already known. A session that opened before its agent had listed
 * its models would otherwise leave every new chat with "Auto" alone to pick from.
 */
export function replacesKnown(known: readonly SessionOption[], next: readonly SessionOption[]) {
  return next.length > 0 && !(lone(next) && known.length > 0 && !lone(known));
}

/**
 * Each agent's mode and model choices, as its last session reported them,
 * kept in app support: a new thread shows them before its first message,
 * and a thread's picks make the defaults for the next (3.5).
 */
export class AgentChoices {
  private all: Partial<Record<AgentId, SessionOption[]>> = {};

  constructor(private readonly appSupport: string) {}

  private get file() {
    return path.join(this.appSupport, "agent", "choices.json");
  }

  async load(): Promise<void> {
    try {
      const raw = JSON.parse(await readFile(this.file, "utf8")) as Record<string, unknown>;
      for (const [id, options] of Object.entries(raw))
        if (isAgentId(id) && Array.isArray(options)) this.all[id] = options as SessionOption[];
    } catch {
      this.all = {};
    }
  }

  get(agent: AgentId): SessionOption[] {
    return this.all[agent] ?? [];
  }

  async set(agent: AgentId, options: SessionOption[]): Promise<void> {
    if (!replacesKnown(this.get(agent), options)) return;
    this.all[agent] = options;
    await mkdir(path.dirname(this.file), { recursive: true });
    await writeFileAtomic(this.file, JSON.stringify(this.all, null, 1));
  }
}
