import type { SectionStatus } from "../map/marks.ts";
import type { TextEdit } from "./bullets.ts";
import { marksEdit } from "./heading-marks.ts";
import { tasksUnder, type SectionTree } from "./tree.ts";

/** Progress in steps (2026-11-24) is read as in progress. */
const plain = (s: SectionStatus): SectionStatus =>
  s === "quarter" || s === "three_quarters" ? "in_progress" : s;

/** A parent's status from those under it (38.16). */
function derive(under: readonly SectionStatus[]): SectionStatus {
  if (under.every((x) => x === "cancelled")) return "cancelled";
  if (under.every((x) => x === "done" || x === "cancelled")) return "done";
  if (under.includes("in_progress")) return "in_progress";
  if (under.includes("blocked")) return "blocked";
  if (under.some((x) => x === "done" || x === "cancelled")) return "in_progress";
  return "pending";
}

/** A parent task's status as it rolled up: what it was, and what it is now. */
export type RolledUp = { index: number; before: SectionStatus; after: SectionStatus };

/**
 * The parent tasks above `changed`, the sections whose status was just set, rolled up from the
 * tasks under them (38.16), deepest first: ✅ when each is ✅ or ❌ (❌ when all are), ⛔ when one
 * failed and none runs, ◐ once any has moved, ◌ while none has. A section set in the same change
 * keeps what it was set to; a box linked to a tracker's issue is left to the tracker.
 */
export function rollUp(tree: SectionTree, changed: readonly number[]): RolledUp[] {
  const set = new Set(changed);
  const above = new Set<number>();
  for (const c of changed)
    for (let p = tree.sections[c]?.parent ?? null; p !== null; p = tree.sections[p]?.parent ?? null)
      if (p > 0 && !set.has(p)) above.add(p);
  const now = new Map<number, SectionStatus>();
  for (const s of tree.sections) if (s.marks?.status) now.set(s.index, plain(s.marks.status));
  const out: RolledUp[] = [];
  const deepest = [...above].sort(
    (a, b) => (tree.sections[b]?.path.length ?? 0) - (tree.sections[a]?.path.length ?? 0),
  );
  for (const i of deepest) {
    const s = tree.sections[i];
    const own = now.get(i);
    if (!s || !own || s.marks?.issue) continue;
    const under = tasksUnder(tree.sections, s).flatMap((t) => {
      const st = now.get(t.index);
      return st ? [st] : [];
    });
    if (under.length === 0) continue;
    const after = derive(under);
    if (after === own) continue;
    now.set(i, after);
    out.push({ index: i, before: own, after });
  }
  return out;
}

/** The edits that write `ups` into their headings, last first, for one text. */
export function rollUpEdits(text: string, tree: SectionTree, ups: readonly RolledUp[]): TextEdit[] {
  return ups
    .flatMap((u) => {
      const s = tree.sections[u.index];
      const e = s ? marksEdit(text, s, { status: u.after }) : null;
      return e ? [e] : [];
    })
    .sort((a, b) => b.from - a.from);
}

/** The text with the parents above `changed` rolled up. */
export function rolledUp(text: string, tree: SectionTree, changed: readonly number[]): string {
  return rollUpEdits(text, tree, rollUp(tree, changed)).reduce(
    (t, e) => t.slice(0, e.from) + e.insert + t.slice(e.to),
    text,
  );
}

/** The sections whose status differs between two parses of the same doc, by index. */
export function statusChanged(before: SectionTree, after: SectionTree): number[] {
  return after.sections.flatMap((s, i) =>
    i > 0 && s.marks?.status !== before.sections[i]?.marks?.status ? [i] : [],
  );
}
