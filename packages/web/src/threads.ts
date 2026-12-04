/** The web's threads as the desktop's side chat and map read them (32.3). */
import { COULD_NOT, isServiceStep, outcomeState, stepName } from "@anur/core";
import type { Kept } from "./box-ids.ts";
import type { Item, Options, Thread } from "./saved.ts";
import type { SessionOption, ThreadView } from "./shared.ts";

export function findOption(threads: readonly Thread[], option: string) {
  for (const thread of threads)
    for (const item of thread.items) {
      if (item.kind !== "options") continue;
      const o = item.options.find((x) => x.id === option);
      if (o) return { thread, set: item, option: o };
    }
  return null;
}

/** The option a thread explores isn't on the map yet, so nothing it finds is either. */
export function waitsOnOption(threads: readonly Thread[], thread: Thread): boolean {
  if (!thread.explores) return false;
  const found = findOption(threads, thread.explores.option);
  return Boolean(found && !found.set.added.includes(found.option.id));
}

type Action = NonNullable<ThreadView["action"]>;

/**
 * An Execute or a Fact-check as its box shows it (Mock 10), as on the Mac:
 * running, waiting on the person, or how it ended, from its report when it made one.
 */
export function actionOf(thread: Thread, busy: boolean, asking: boolean): Action {
  const steps = thread.items.filter((i): i is Extract<Item, { kind: "tool" }> => i.kind === "tool");
  const services = steps.filter((t) => isServiceStep(t.title) && t.status === "completed").length;
  const did = services ? `${String(services)} in services` : "";
  if (busy) {
    const step = steps.at(-1);
    return {
      state: asking ? "needs" : "running",
      detail: asking
        ? "Needs you"
        : step && !/^(completed|failed)$/.test(step.status)
          ? stepName(step.title)
          : "Working…",
      ask: null,
    };
  }
  const { outcome, ended } = thread;
  if (outcome && outcome.turn === ended?.turn) {
    const { turn: _turn, ...said } = outcome;
    return { ...outcomeState(said, did), ask: null, outcome: said };
  }
  if (ended?.how === "stopped")
    return { state: "stopped", detail: `At step ${String(steps.length)}`, ask: null };
  if (ended?.how === "error") {
    const error = thread.items.findLast((i) => i.kind === "error");
    return {
      state: "failed",
      detail: (error?.kind === "error" ? error.text : "").slice(0, 40) || "It failed",
      ask: null,
    };
  }
  const last = thread.items.findLast((i) => i.kind === "message" && i.role === "agent");
  if (last?.kind === "message" && COULD_NOT.test(last.text))
    return { state: "needs", detail: "Didn't finish", ask: null };
  return { state: "done", detail: did || `${String(steps.length)} steps`, ask: null };
}

export function viewOf(
  thread: Thread,
  boxes: readonly Kept[],
  turn: { since: number } | null,
  choices: SessionOption[],
  asking: boolean,
): ThreadView {
  const reply = thread.items.findLast((i) => i.kind === "message" && i.role === "agent");
  const purpose = thread.purpose ?? null;
  return {
    id: thread.id,
    section: thread.box,
    path: boxes.find((b) => b.id === thread.box)?.path ?? null,
    title: thread.title,
    closed: Boolean(thread.closed),
    busy: turn !== null,
    busySince: turn?.since ?? null,
    lastAt: thread.lastAt,
    lastReply:
      reply?.kind === "message" ? reply.text.replace(/\s+/g, " ").trim().slice(0, 140) : null,
    ...(thread.startedAt ? { startedAt: thread.startedAt } : {}),
    reads: [],
    items: thread.items,
    options: choices,
    tokens: null,
    purpose,
    explores: thread.explores,
    ...(thread.plans ? { plans: true } : {}),
    action: purpose ? actionOf(thread, turn !== null, asking) : null,
    agent: "claude-code",
  };
}

/** What an explore thread's agent is told: that option, and what it narrows, never the others. */
export function explorePrompt(
  threads: readonly Thread[],
  option: string,
  ask: string | null,
): string | null {
  const found = findOption(threads, option);
  if (!found) return null;
  const { set, option: o } = found;
  const chain: { title: string; text: string }[] = [];
  let up = found.thread.explores;
  for (let n = 0; up && n < 6; n++) {
    const narrows = findOption(threads, up.option);
    if (!narrows) break;
    chain.push(narrows.option);
    up = narrows.thread.explores;
  }
  return [
    `You're exploring one option, picked among ${String(set.options.length)} to look into. The others are left out on purpose, so this stays about this one.`,
    `The option: **${o.title}**`,
    o.text,
    ...chain.flatMap((c) => [`It narrows an option picked earlier, **${c.title}**:`, c.text]),
    "Nothing from here reaches the map until they keep this option, so don't change the map and don't write as if it were chosen.",
    ask
      ? `They ask about it: ${ask}`
      : "Work it through in your reply: what it would take, what could go wrong, and what it costs. If it splits into narrower ways to do it, offer those as options: each they keep goes in under this one.",
  ].join("\n\n");
}

/** A set's options, given IDs, as the side chat shows them. */
export function optionsItem(
  turn: string,
  heading: string | null,
  within: string | null,
  options: { title: string; text: string; why: string }[],
): Options {
  return {
    kind: "options",
    turn,
    options: options.map((o) => ({ ...o, id: crypto.randomUUID() })),
    used: null,
    explored: [],
    within,
    heading,
    several: true,
    added: [],
    skipped: [],
  };
}
