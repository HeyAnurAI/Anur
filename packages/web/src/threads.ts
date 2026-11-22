/** The web's threads as the desktop's map and thread list read them. */
import type { Kept } from "./box-ids.ts";
import type { Item, Options, Thread } from "./saved.ts";
import type { ThreadView } from "./shared.ts";

type ViewItem = ThreadView["items"][number];

/** A map box names a thread, or one box's part of a thread. */
const AT = "@";
export const threadIdOf = (viewId: string) => viewId.split(AT)[0] ?? viewId;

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

const optionsItem = (o: Options): ViewItem => ({
  kind: "options",
  turn: o.id,
  options: o.options,
  used: null,
  explored: o.explored,
  within: o.within,
  heading: o.choice || null,
  several: true,
  added: o.added,
  skipped: o.skipped,
});

function viewItem(item: Item): ViewItem[] {
  if (item.kind === "options") return [optionsItem(item)];
  if (item.kind === "person" || item.kind === "agent")
    return [{ kind: "message", turn: "", role: item.kind, text: item.text }];
  return [];
}

export function viewOf(
  thread: Thread,
  boxes: readonly Kept[],
  busy: boolean,
  items: ViewItem[] = thread.items.flatMap(viewItem),
  at: string = thread.box,
  title: string = thread.title,
): ThreadView {
  const reply = thread.items.findLast((i) => i.kind === "agent");
  return {
    id: at === thread.box ? thread.id : `${thread.id}${AT}${at}`,
    section: at,
    path: boxes.find((b) => b.id === at)?.path ?? null,
    title,
    closed: false,
    busy,
    lastAt: thread.lastAt,
    lastReply: reply ? reply.text.replace(/\s+/g, " ").trim().slice(0, 140) : null,
    reads: [],
    items,
    options: [],
    tokens: null,
    purpose: null,
    explores: at === thread.box ? thread.explores : null,
    agent: "claude-code",
  };
}

/**
 * For the map, options hang under the box they're for: a thread that offered
 * them for another box shows there too, with just those options.
 */
export function mapViews(
  threads: readonly Thread[],
  boxes: readonly Kept[],
  busy: ReadonlySet<string>,
): ThreadView[] {
  return threads.flatMap((thread) => {
    const sets = thread.items.filter((i) => i.kind === "options");
    const elsewhere = [...new Set(sets.map((s) => s.box))].filter((b) => b !== thread.box);
    return [thread.box, ...elsewhere].map((at) => {
      const here = sets.filter((s) => s.box === at);
      // One choice here: its name is the line's label, as a short one reads at a glance.
      const choices = new Set(here.map((s) => s.choice));
      const only = choices.size === 1 ? here[0]?.choice : "";
      return viewOf(
        thread,
        boxes,
        busy.has(thread.id),
        here.map(optionsItem),
        at,
        only || thread.title,
      );
    });
  });
}

/** A box's threads, newest first; the middle box lists the whole map's. */
export function threadsOn(threads: readonly Thread[], box: string | null): Thread[] {
  return threads
    .filter(
      (t) =>
        box === null || t.box === box || t.items.some((i) => i.kind === "options" && i.box === box),
    )
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

/** What an explore thread's agent is told: that option, and what it narrows, never the others. */
export function explorePrompt(threads: readonly Thread[], option: string): string | null {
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
    "Nothing from here reaches the map until they add this option, so don't change the map and don't write as if it were chosen.",
    "Work it through in your reply: what it would take, what could go wrong, and what it costs. If it splits into narrower ways to do it, offer those as options: each they keep goes in under this one.",
  ].join("\n\n");
}
