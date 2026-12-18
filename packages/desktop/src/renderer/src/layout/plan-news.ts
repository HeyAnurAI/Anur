import { usageLimit } from "@anur/core";
import type { PlanLine } from "./task-run.ts";

/** What a notification says (38.24): the plan by name, the step, and the step to open. */
export type PlanNews = { title: string; body: string; path: string[] | null };

const same = (a: readonly string[], b: readonly string[]) => a.join("\u0000") === b.join("\u0000");

function said(l: PlanLine): string {
  const step = l.path.at(-1) ?? "";
  if (l.state === "asks") return `${step} asks you before it runs`;
  if (l.state === "needs") return `${step} needs you`;
  if (l.state === "failed") return `${step} failed`;
  return l.resets
    ? `${step} hit the usage limit; the plan starts again at ${usageLimit.when(l.resets)}`
    : `${step} hit the usage limit`;
}

/**
 * What the person is told when a plan stops for them or ends (38.24, PRD § Being told):
 * steps newly waiting on them (`waiting`, the plan's held and asking steps), failed or limited,
 * all in one; or the plan done. Null when nothing new happened, so nothing is said twice.
 */
export function planNews(
  name: string,
  before: { lines: readonly PlanLine[]; ended: boolean } | null,
  lines: readonly PlanLine[],
  ended: boolean,
  waiting: readonly (readonly string[])[],
  /** Steps the plan went through: run, skipped or done by hand. */
  through = 0,
): PlanNews | null {
  const was = (l: PlanLine) =>
    before?.lines.some((b) => b.current && b.state === l.state && same(b.path, l.path)) ?? false;
  const fresh = lines.filter((l) => l.current && waiting.some((w) => same(w, l.path)) && !was(l));
  const first = fresh[0];
  if (first) return { title: name, body: fresh.map(said).join(" · "), path: first.path };
  // Counted from the plan's own record: the box's ✅ lands a moment after it ends.
  if (ended && before && !before.ended) {
    const steps = lines.filter((l) => l.state !== "section").length;
    return {
      title: name,
      body: `Plan done · ${String(Math.min(through, steps))} of ${String(steps)}`,
      path: null,
    };
  }
  return null;
}
