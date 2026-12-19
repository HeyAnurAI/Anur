import { planRun } from "@anur/core";
import { useSyncExternalStore } from "react";

/**
 * A plan's steps, run in order (38.7): the logic is core's (`planRun`), the same for both
 * hosts; the window keeps the plan going now.
 */
export type Step = planRun.Step;
export type Lane = planRun.Lane;
export type TaskRun = planRun.TaskRun;
export type PlanLine = planRun.PlanLine;
export const {
  stuck,
  waitingAt,
  currents,
  canExecute,
  runOf,
  limited,
  stepTasks,
  fromHere,
  idle,
  skipChecked,
  recheck,
  retryStep,
  passStep,
  addSteps,
  holdAt,
  goStep,
  planLines,
  planSummary,
  pathsOf,
  remap,
  requeue,
  queuedNext,
} = planRun;

/**
 * The window's plans (Design - Several Plans): every plan of its folder, each with its own ID,
 * kept apart from the panel, which is drawn anew per box.
 */
let all: TaskRun[] = [];
const listeners = new Set<() => void>();
let made = 0;
export const plans = {
  get: (): readonly TaskRun[] => all,
  set: (next: readonly TaskRun[]) => {
    all = [...next];
    for (const l of listeners) l();
  },
  /** The plan with this ID, or null. */
  of: (id: string | null | undefined) => all.find((p) => p.id === id) ?? null,
  /** This plan, in place of the one with its ID; null drops that one. */
  put: (id: string, run: TaskRun | null) => {
    const at = all.findIndex((p) => p.id === id);
    plans.set(
      run === null
        ? all.filter((p) => p.id !== id)
        : at < 0
          ? [...all, { ...run, id }]
          : all.map((p, i) => (i === at ? { ...run, id } : p)),
    );
  },
  /** A new plan's ID, never one in use. */
  newId: () => `plan-${String(Date.now())}-${String(++made)}`,
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
};

export function usePlans(): readonly TaskRun[] {
  return useSyncExternalStore(plans.subscribe, plans.get);
}

/** The doc's plans that run: not ended. */
export const going = (list: readonly TaskRun[], doc: string | null) =>
  list.filter((p) => !p.ended && (!p.doc || p.doc === doc));

/** The plan that holds this step, on this doc: started, waiting or still to run. */
export function holding(
  list: readonly TaskRun[],
  path: readonly string[],
  doc: string | null,
): TaskRun | null {
  const same = (a: readonly string[], b: readonly string[]) =>
    a.length === b.length && a.every((x, i) => x === b[i]);
  return (
    list.find(
      (p) =>
        (!p.doc || p.doc === doc) &&
        ((p.all ?? []).some((x) => same(x, path)) || pathsOf(p).some((x) => same(x, path))),
    ) ?? null
  );
}
