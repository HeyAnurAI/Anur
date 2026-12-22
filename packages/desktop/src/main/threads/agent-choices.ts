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

/** Whether an agent's model menu changed, as when it was updated and lists a new model. */
export function modelsChanged(known: readonly SessionOption[], next: readonly SessionOption[]) {
  const menu = (options: readonly SessionOption[]) =>
    JSON.stringify(options.find((o) => o.id === "model")?.choices.map((c) => [c.value, c.name]));
  return known.length > 0 && next.length > 0 && menu(known) !== menu(next);
}

const FRESH_MS = 60 * 60_000;
const LONE_MS = 20_000;

/**
 * When to ask an agent for its choices again: once a launch, then hourly, since an agent
 * updates itself while Anur stays open. Sooner while only a lone model is known.
 */
export class ChoicesDue {
  private readonly asked = new Map<AgentId, number>();

  /** True when it's time, counting this ask as made. */
  take(agent: AgentId, known: readonly SessionOption[], now = Date.now()): boolean {
    const at = this.asked.get(agent);
    const every = known.length > 0 && lone(known) ? LONE_MS : FRESH_MS;
    if (at !== undefined && now - at <= every) return false;
    this.asked.set(agent, now);
    return true;
  }

  /** None could be read, as when signed out: the next call asks again. */
  failed(agent: AgentId): void {
    this.asked.delete(agent);
  }
}

/**
 * Each agent's mode and model choices, as its last session reported them,
 * kept in app support: a new thread shows them before its first message,
 * and a thread's picks make the defaults for the next (3.5).
 */
export class AgentChoices {
  private all: Partial<Record<AgentId, SessionOption[]>> = {};
  /** The saves under way, one after another, so an older one never lands last. */
  private saving: Promise<void> = Promise.resolve();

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

  /**
   * Known at once, and saved behind. A save that fails (a full disk) is only logged: the
   * agent is asked again next launch, and unhandled it would end Connect's host and its chats.
   */
  set(agent: AgentId, options: SessionOption[]): void {
    if (!replacesKnown(this.get(agent), options)) return;
    this.all[agent] = options;
    const text = JSON.stringify(this.all, null, 1);
    this.saving = this.saving
      .then(async () => {
        await mkdir(path.dirname(this.file), { recursive: true });
        await writeFileAtomic(this.file, text);
      })
      .catch((e: unknown) => {
        console.warn("The agents' choices couldn't be saved:", e);
      });
  }

  /** Once what was set so far is saved, or couldn't be. */
  saved(): Promise<void> {
    return this.saving;
  }
}
