import type { SectionNode } from "@anur/core";
import type { ThreadView } from "../../../shared/ipc-contract.ts";

type OptionsItem = Extract<ThreadView["items"][number], { kind: "options" }>;

/** A set of tasks the person asked for, with those not yet in the doc (2026-12-11). */
export type ToLand = { thread: ThreadView; options: OptionsItem["options"]; key: string };

/** How many times a set is tried before the page stops: a try can find its box not drawn yet. */
export const LAND_TRIES = 3;

/**
 * The sets of tasks to put in the doc now: marked to land by main, written in full, with tasks
 * not yet added or dropped, and tried fewer than LAND_TRIES times. Counts each try in `tries`.
 * `landed`: tasks this page already put in, while the chat's view still says otherwise.
 */
export function setsToLand(
  threads: readonly ThreadView[],
  tries: Map<string, number>,
  landed: ReadonlySet<string> = new Set(),
): ToLand[] {
  const out: ToLand[] = [];
  for (const thread of threads) {
    for (const item of thread.items) {
      if (item.kind !== "options" || !item.lands || item.drafting) continue;
      // Under the box it was proposed for, else its chat's: one or the other must be drawn.
      if (!(item.box ?? thread.path)) continue;
      const options = item.options.filter(
        (o) => !item.added.includes(o.id) && !item.skipped.includes(o.id) && !landed.has(o.id),
      );
      if (options.length === 0) continue;
      const key = `${thread.id}:${item.turn}:${item.options.map((o) => o.id).join(",")}`;
      const n = tries.get(key) ?? 0;
      if (n >= LAND_TRIES) continue;
      tries.set(key, n + 1);
      out.push({ thread, options, key });
    }
  }
  return out;
}

type Section = Pick<
  SectionNode,
  "path" | "children" | "marks" | "headingRange" | "ownRange" | "subtreeRange"
>;

const plain = (t: string) => t.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * The boxes a set's tasks became that are still as they landed (2026-12-12): under its box,
 * named as the task, still ◌, the same text, nothing under them. The chat's Undo takes these
 * out; one the person changed is theirs, and stays.
 */
export function landedUnchanged(
  sections: readonly Section[],
  text: string,
  box: readonly string[],
  options: readonly { id: string; title: string; text: string }[],
): { option: string; from: number; to: number }[] {
  const out: { option: string; from: number; to: number }[] = [];
  for (const o of options) {
    const s = sections.find(
      (x) =>
        x.path.length === box.length + 1 &&
        box.every((p, i) => x.path[i] === p) &&
        plain(x.path.at(-1) ?? "") === plain(o.title.replace(/\s*◌\s*$/u, "")),
    );
    if (!s || s.children.length > 0 || s.marks?.status !== "pending") continue;
    const own = text.slice(s.headingRange?.to ?? s.ownRange.from, s.ownRange.to);
    if (plain(own) !== plain(o.text)) continue;
    out.push({ option: o.id, from: s.subtreeRange.from, to: s.subtreeRange.to });
  }
  return out;
}
