/** The web's threads as the desktop's side chat and map read them (32.3). */
import { runState } from "@anur/core";
import { type AgentId, isAgentId } from "../../desktop/src/shared/agents.ts";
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
 * its facts from the saved thread, its state from the run pipeline's Check stage.
 */
export function actionOf(thread: Thread, running: string | null, asking: boolean): Action {
  const { outcome, ended } = thread;
  const error = thread.items.findLast((i) => i.kind === "error");
  const last = thread.items.findLast((i) => i.kind === "message" && i.role === "agent");
  // The latest turn's report, as soon as it lands: the running turn's, or the last one's.
  const reported = outcome && outcome.turn === (running ?? ended?.turn) ? outcome : null;
  return runState({
    planWaiting: null,
    asking,
    busy: running !== null,
    steps: thread.items.filter((i): i is Extract<Item, { kind: "tool" }> => i.kind === "tool"),
    made: 0,
    outcome: reported ? { kind: reported.kind, note: reported.note, send: reported.send } : null,
    ended:
      ended?.how === "stopped"
        ? { how: "stopped" }
        : ended?.how === "error"
          ? { how: "error", why: error?.kind === "error" ? error.text : "" }
          : null,
    lastReply: last?.kind === "message" ? last.text : null,
  });
}

export function viewOf(
  thread: Thread,
  boxes: readonly Kept[],
  turn: { id: string; since: number } | null,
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
    action: purpose ? actionOf(thread, turn?.id ?? null, asking) : null,
    // The agent it runs on, as the Mac app's chat names it; Claude Code until it's another (34.5).
    agent: thread.agent && isAgentId(thread.agent) ? thread.agent : "claude-code",
    turnAgents: Object.fromEntries(
      Object.entries(thread.turnAgents ?? {}).filter((e): e is [string, AgentId] =>
        isAgentId(e[1]),
      ),
    ),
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

/**
 * A set shown while its call was written, carried onto `options` as more come or
 * the call lands: an option the same by title keeps its id, so a pick made early holds.
 */
export function keptOf(
  was: Options | undefined,
  options: readonly { title: string; text: string; why?: string | undefined }[],
): Partial<Options> {
  if (!was) return {};
  return {
    options: options.map((o, i) => {
      const old = was.options[i];
      return { ...o, id: old?.title === o.title ? old.id : crypto.randomUUID() };
    }),
    used: was.used,
    explored: was.explored,
    added: was.added,
    skipped: was.skipped,
  };
}
