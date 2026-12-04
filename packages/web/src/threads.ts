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

const oneLine = (t: string) => t.replace(/\s+/g, " ").trim();
const OPTION_DEPTH = 6;

/**
 * Where a kept option is on the map: under the box it was offered for, inside
 * the options it narrows, as adding it put it. Null while it's only offered.
 */
export function keptBoxOf(
  threads: readonly Thread[],
  boxes: readonly Kept[],
  option: string,
): string | null {
  const found = findOption(threads, option);
  if (!found?.set.added.includes(option)) return null;
  const base = boxes.find((b) => b.id === found.set.box);
  if (!base) return null;
  const titles = [oneLine(found.option.title)];
  for (let at = found.set.within, n = 0; at && n < OPTION_DEPTH; n++) {
    const up = findOption(threads, at);
    if (!up) break;
    titles.unshift(oneLine(up.option.title));
    at = up.set.within;
  }
  const path = [...base.path, ...titles].join("\n");
  return boxes.find((b) => b.path.join("\n") === path)?.id ?? null;
}

/** Options found exploring hang under the option they narrow, once it's kept. */
export const setBox = (threads: readonly Thread[], boxes: readonly Kept[], set: Options) =>
  (set.within && keptBoxOf(threads, boxes, set.within)) || set.box;

/** An explore thread belongs to its option, once that's kept; before, to the box it was offered for. */
export const threadBox = (threads: readonly Thread[], boxes: readonly Kept[], thread: Thread) =>
  (thread.explores && keptBoxOf(threads, boxes, thread.explores.option)) || thread.box;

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
  home: string = thread.box,
  items: ViewItem[] = thread.items.flatMap(viewItem),
  at: string = home,
  title: string = thread.title,
): ThreadView {
  const reply = thread.items.findLast((i) => i.kind === "agent");
  return {
    id: at === home ? thread.id : `${thread.id}${AT}${at}`,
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
    explores: at === home ? thread.explores : null,
    ...(thread.plans ? { plans: true } : {}),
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
    const home = threadBox(threads, boxes, thread);
    const sets = thread.items
      .filter((i) => i.kind === "options")
      .map((set) => ({ set, at: setBox(threads, boxes, set) }));
    const elsewhere = [...new Set(sets.map((s) => s.at))].filter((b) => b !== home);
    return [home, ...elsewhere].map((at) => {
      const here = sets.filter((s) => s.at === at).map((s) => s.set);
      // One choice here: its name is the line's label, as a short one reads at a glance.
      const choices = new Set(here.map((s) => s.choice));
      const only = choices.size === 1 ? here[0]?.choice : "";
      return viewOf(
        thread,
        boxes,
        busy.has(thread.id),
        home,
        here.map(optionsItem),
        at,
        only || thread.title,
      );
    });
  });
}

/** A box's threads, newest first; the middle box lists the whole map's. */
export function threadsOn(
  threads: readonly Thread[],
  boxes: readonly Kept[],
  box: string | null,
): Thread[] {
  return threads
    .filter(
      (t) =>
        box === null ||
        threadBox(threads, boxes, t) === box ||
        t.items.some((i) => i.kind === "options" && setBox(threads, boxes, i) === box),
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
