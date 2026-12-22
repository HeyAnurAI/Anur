/**
 * Actions on a choice on the map (30.32, 31.1): Keep and Drop, the one gesture
 * for anything faint; Explore stays in its right-click menu.
 */
import type { SectionStatus } from "@anur/core";

/**
 * What a choice on the map offers on hover (31.1): Keep, and Drop while it's
 * still open. Faint until kept, one gesture for anything Claude sends back.
 */
export function choiceActs(b: {
  several?: boolean;
  notPicked?: boolean;
  explored?: boolean;
  exploring?: boolean;
  skipped?: boolean;
}): { keep: string; drop: boolean } | null {
  if (b.exploring) return null;
  return { keep: "Keep", drop: !b.notPicked && !b.skipped };
}

/**
 * What a task's bar offers beside Done: Execute on any task still open, whatever its status,
 * since a person sets In progress by hand too. Not while an Execute runs on it, so it never
 * starts twice, nor while what its run made waits on Send.
 */
export function taskExecutes(t: {
  status: SectionStatus | null | undefined;
  running: boolean;
  sends: boolean;
}): boolean {
  if (!t.status || t.status === "done" || t.status === "cancelled") return false;
  return !t.running && !t.sends;
}

/** A thread's set of options, as far as acting on one goes. */
export type OptionSet = {
  several?: boolean;
  heading: string | null;
  used: string | null;
  added: readonly string[];
  explored: readonly string[];
  skipped?: readonly string[];
  options: readonly { id: string }[];
};

/** What pressing Use or Explore on a choice's box does: the card's own call, or nothing. */
export function choicePress(
  set: OptionSet,
  option: string,
  act: "use" | "explore" | "skip",
):
  | { kind: "explore" }
  | { kind: "skip" }
  | { kind: "use"; how: "replace" | "subsection" | "also"; heading: string | null }
  | null {
  if (!set.options.some((o) => o.id === option)) return null;
  if (act === "explore") return set.explored.includes(option) ? null : { kind: "explore" };
  // Drop: any option not kept yet, a part or a choice alike (31.1).
  if (act === "skip")
    return set.used !== option && !set.added.includes(option) && !set.skipped?.includes(option)
      ? { kind: "skip" }
      : null;
  if (set.several)
    return set.added.includes(option)
      ? null
      : { kind: "use", how: "subsection", heading: set.heading ?? null };
  if (set.used === option || set.added.includes(option)) return null;
  // Kept once one is picked: beside it, each in its own subsection, never in its place (Harshit, 2026-12-03).
  return set.used
    ? { kind: "use", how: "also", heading: set.heading }
    : { kind: "use", how: "replace", heading: set.heading };
}
