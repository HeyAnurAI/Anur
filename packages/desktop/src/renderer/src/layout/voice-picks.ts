import { AGENTS, type AgentId } from "../../../shared/agents.ts";
import type { AgentRow, SessionOption } from "../../../shared/ipc-contract.ts";
import { INTENT_MODEL } from "../../../shared/intent-models.ts";
import { VOICE_EFFORT } from "../../../shared/voice-ask.ts";
import { anur } from "../bridge.ts";

/**
 * Who answers in voice mode, picked in Settings → Voice and kept on this
 * computer: the agent, and its model and thinking level. Nothing picked is the
 * recommended one of each: quick to answer matters more here than anywhere.
 */
export type VoiceSaved = {
  agent: AgentId | null;
  /** By agent: the model and thinking level picked for it, by the agent's own values. */
  picks: Partial<Record<AgentId, { model?: string; effort?: string }>>;
};
export type Choice = { value: string; name: string; recommended: boolean };
export type VoicePicks = {
  agent: AgentId;
  agents: { id: AgentId; name: string; recommended: boolean }[];
  /** Null when the agent offers none, or hasn't listed them yet. */
  model: { id: string; value: string; choices: Choice[] } | null;
  effort: { id: string; value: string; choices: Choice[] } | null;
  /** What a voice turn is started with. */
  options: { id: string; value: string }[];
};

const KEY = "anur.voiceAgent";
export const VOICE_AGENT: AgentId = "claude-code";

export function loadVoiceSaved(
  storage: Pick<Storage, "getItem"> = window.localStorage,
): VoiceSaved {
  try {
    const raw = JSON.parse(storage.getItem(KEY) ?? "{}") as Partial<VoiceSaved>;
    return {
      agent: raw.agent && raw.agent in AGENTS ? raw.agent : null,
      picks: raw.picks && typeof raw.picks === "object" ? raw.picks : {},
    };
  } catch {
    return { agent: null, picks: {} };
  }
}

export function saveVoiceSaved(
  saved: VoiceSaved,
  storage: Pick<Storage, "setItem"> = window.localStorage,
) {
  try {
    storage.setItem(KEY, JSON.stringify(saved));
  } catch {
    // Storage blocked: the picks hold until Anur restarts.
  }
}

const isEffort = (o: SessionOption) => /effort|thinking/i.test(`${o.id} ${o.name}`);

/** The model recommended for voice among an agent's: the one its told lines are read with. */
export function recommendedModel(agent: AgentId, model: SessionOption): string | null {
  const word = INTENT_MODEL[agent];
  if (!word) return null;
  const has = (c: { value: string; name: string }) =>
    `${c.value} ${c.name}`.toLowerCase().includes(word);
  return model.choices.find(has)?.value ?? null;
}

/** The thinking level recommended for voice: the lowest the agent offers. */
export const recommendedEffort = (effort: SessionOption): string | null =>
  effort.choices.find((c) => VOICE_EFFORT.test(c.value) || VOICE_EFFORT.test(c.name))?.value ??
  null;

/** One option as Settings shows it and a turn sets it: the saved pick if still offered, else the recommended, else the agent's own. */
export function picked(
  option: SessionOption,
  saved: string | undefined,
  recommended: string | null,
) {
  const offered = (v: string | null | undefined) =>
    v != null && option.choices.some((c) => c.value === v);
  const value = offered(saved)
    ? (saved as string)
    : offered(recommended)
      ? (recommended as string)
      : option.current;
  return {
    id: option.id,
    value,
    choices: option.choices.map((c) => ({
      value: c.value,
      name: c.name,
      recommended: c.value === recommended,
    })),
  };
}

/** The agent voice runs on: the one picked if it is still switched on, else Claude Code if it is, else the default. */
export function voiceAgent(saved: AgentId | null, rows: readonly AgentRow[], fallback: AgentId) {
  const on = rows.filter((r) => r.on && r.ready).map((r) => r.id);
  if (saved && on.includes(saved)) return saved;
  return on.includes(VOICE_AGENT)
    ? VOICE_AGENT
    : on.includes(fallback)
      ? fallback
      : (on[0] ?? fallback);
}

/** A chat as far as who answers in it goes: its agent, and its model and thinking level among its options. */
export type ChatAgent = { agent: AgentId; options: readonly SessionOption[] };

/**
 * Who answers in a chat that voice mode goes on in, when that isn't voice's own agent, model
 * and thinking level: named for the voice bar ("Opus 5.5 · High"), which is what tells the
 * person why an answer is slower than voice's usually are. Null when it is voice's own.
 */
export function otherThanVoice(chat: ChatAgent, picks: VoicePicks): string | null {
  const other = chat.agent !== picks.agent;
  const same = picks.options.every((p) => {
    const mine = chat.options.find((o) => o.id === p.id);
    return !mine || mine.current === p.value;
  });
  if (!other && same) return null;
  const named = (o: SessionOption | undefined) =>
    o?.choices.find((c) => c.value === o.current)?.name;
  const parts = [
    // Another agent is named; the same one is known by its model.
    other ? AGENTS[chat.agent].name : undefined,
    named(chat.options.find((o) => o.id === "model")),
    named(chat.options.find(isEffort)),
  ].filter((x): x is string => !!x);
  return parts.join(" · ") || AGENTS[chat.agent].name;
}

let now: VoicePicks | null = null;
/** The picks last worked out, for a turn that can't wait on them. */
export const voicePicksNow = () => now;

/** Work the picks out again from what is saved and what the agent offers now. */
export async function readVoicePicks(): Promise<VoicePicks | null> {
  const saved = loadVoiceSaved();
  const read = await Promise.all([
    anur.call("agents:list", {}).then((r) => r.agents),
    anur.call("settings:get", {}),
  ]).catch(() => null);
  if (!read) return now;
  const [rows, main] = read;
  const agent = voiceAgent(saved.agent, rows, main.defaultAgent);
  const mine = saved.picks[agent] ?? {};
  let options = (await anur.call("agent:options", { agent }).catch(() => ({ options: [] })))
    .options;
  const modelOption = options.find((o) => o.id === "model");
  const model = modelOption
    ? picked(modelOption, mine.model, recommendedModel(agent, modelOption))
    : null;
  // A model other than the agent's own brings its own thinking levels: read for that model.
  if (model && modelOption && model.value !== modelOption.current) {
    const withModel = await anur
      .call("agent:options-with", { agent, picks: [{ id: model.id, value: model.value }] })
      .catch(() => ({ options: [] }));
    if (withModel.options.length) options = withModel.options;
  }
  const effortOption = options.find(isEffort);
  const effort = effortOption
    ? picked(effortOption, mine.effort, recommendedEffort(effortOption))
    : null;
  now = {
    agent,
    agents: rows
      .filter((r) => r.on && r.ready)
      .map((r) => ({ id: r.id, name: r.name, recommended: r.id === VOICE_AGENT })),
    model,
    effort,
    options: [model, effort].flatMap((o) => (o ? [{ id: o.id, value: o.value }] : [])),
  };
  return now;
}
