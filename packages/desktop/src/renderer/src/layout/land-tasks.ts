import type { ThreadView } from "../../../shared/ipc-contract.ts";

type OptionsItem = Extract<ThreadView["items"][number], { kind: "options" }>;

/** A set of tasks the person asked for, with those not yet in the doc (2026-12-11). */
export type ToLand = { thread: ThreadView; options: OptionsItem["options"]; key: string };

/** How many times a set is tried before the page stops: a try can find its box not drawn yet. */
export const LAND_TRIES = 3;

/**
 * The sets of tasks to put in the doc now: marked to land by main, written in full, with tasks
 * not yet added or dropped, and tried fewer than LAND_TRIES times. Counts each try in `tries`.
 */
export function setsToLand(threads: readonly ThreadView[], tries: Map<string, number>): ToLand[] {
  const out: ToLand[] = [];
  for (const thread of threads) {
    for (const item of thread.items) {
      if (item.kind !== "options" || !item.lands || item.drafting) continue;
      // Under the box it was proposed for, else its chat's: one or the other must be drawn.
      if (!(item.box ?? thread.path)) continue;
      const options = item.options.filter(
        (o) => !item.added.includes(o.id) && !item.skipped.includes(o.id),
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
