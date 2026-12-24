import type { SectionTree } from "@anur/core";
import type { ThreadView } from "../../../shared/ipc-contract.ts";
import { choiceActs } from "./map-acts.ts";
import { type Box, mapBoxes } from "./map-boxes.ts";

/**
 * A chat's options as the page shows them (2026-12-24; mock: AnurObsidian
 * `engineering/mocks/Mock - Options on the Page.html`, A): one row under the section
 * they are for, the map's dashed pills. Which options show, under which section, and
 * what is folded as not picked is read from the map's own boxes, so the page can
 * never disagree with the map.
 *
 * They are drawn from the chats' records, never written into the doc: no agent is
 * given them (`context/bundle.test.ts` in core holds that line).
 */
export type PageOption = {
  id: string;
  thread: string;
  title: string;
  text: string;
  /** Passed over when another was kept: grey, shown while its fold is open. */
  passed: boolean;
  /** The agent is working on it now: nothing to press. */
  exploring: boolean;
  keep: boolean;
  drop: boolean;
  explore: boolean;
};

export type PageOptionRow = {
  key: string;
  /** The section it sits under: its place in the tree, and its heading path. */
  index: number;
  path: readonly string[];
  /** The chat it came from, and the name its row carries: the choice's, else the chat's. */
  thread: string;
  label: string;
  options: PageOption[];
  /** The options passed over once one was kept, folded into one chip. */
  fold: { id: string; count: number; open: boolean } | null;
};

const idOf = (index: number) => `s:${String(index)}`;

/** Whether any chat has options to draw at all: most docs have none, and nothing is laid out. */
const anyOptions = (threads: readonly ThreadView[]) =>
  threads.some((t) => !t.closed && t.items.some((x) => x.kind === "options"));

export function pageOptionRows(input: {
  tree: SectionTree;
  threads: readonly ThreadView[];
  docPath: string;
  /** The "N not picked" chips opened on this page. */
  unfolded: ReadonlySet<string>;
  writable: boolean;
}): PageOptionRow[] {
  const { tree, threads, docPath, unfolded, writable } = input;
  if (!anyOptions(threads)) return [];
  const boxes = mapBoxes({
    tree,
    threads: threads.filter((t) => !t.closed),
    previews: [],
    idOf,
    docs: [],
    docPath,
    links: false,
    unfolded,
    writable,
    docText: () => "",
    sidesKept: new Map(),
    moved: {},
    drag: null,
    keepSides: () => undefined,
  });
  const byId = new Map(boxes.map((b) => [b.id, b]));
  // The order the chat offered them in, whatever order the map laid them out in.
  const order = new Map<string, number>();
  for (const t of threads)
    for (const x of t.items)
      if (x.kind === "options") for (const o of x.options) order.set(o.id, order.size);
  const rows = new Map<string, PageOptionRow>();
  for (const b of boxes) {
    if (b.kind !== "option" || !b.thread) continue;
    // Up to the section it hangs under, past a choice's or a chat's label on the way.
    let label: Box | null = null;
    let at = b.parent ? byId.get(b.parent) : undefined;
    for (let n = 0; at && at.kind !== "section" && n < 20; n++) {
      if (at.kind === "thread") label ??= at;
      at = at.parent ? byId.get(at.parent) : undefined;
    }
    const section = at?.kind === "section" ? tree.sections[at.index] : undefined;
    if (!section) continue;
    const key = `${String(section.index)}\u0000${b.thread.id}\u0000${label?.id ?? ""}`;
    const row = rows.get(key) ?? {
      key,
      index: section.index,
      path: section.path,
      thread: b.thread.id,
      label: label?.label ?? b.thread.title,
      options: [],
      fold: null,
    };
    rows.set(key, row);
    if (b.fold) {
      row.fold = { id: b.id, count: b.fold.count, open: b.fold.open };
      continue;
    }
    if (!b.option) continue;
    const acts = writable ? choiceActs(b) : null;
    row.options.push({
      id: b.option.id,
      thread: b.thread.id,
      title: b.option.title,
      text: b.option.text,
      passed: Boolean(b.notPicked),
      exploring: Boolean(b.exploring),
      keep: Boolean(acts),
      drop: Boolean(acts?.drop),
      explore: writable && !b.exploring && !b.explored,
    });
  }
  for (const row of rows.values())
    row.options.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  // Down the page as its sections run, a section's rows in the order of its chats.
  const chat = new Map(threads.map((t, i) => [t.id, i]));
  return [...rows.values()].sort(
    (a, b) => a.index - b.index || (chat.get(a.thread) ?? 0) - (chat.get(b.thread) ?? 0),
  );
}
