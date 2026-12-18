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
} = planRun;

/** The task run under way, kept apart from the panel, which is drawn anew per box. */
let current: TaskRun | null = null;
const listeners = new Set<() => void>();
export const taskRun = {
  get: () => current,
  set: (next: TaskRun | null) => {
    current = next;
    for (const l of listeners) l();
  },
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
};

export function useTaskRun(): TaskRun | null {
  return useSyncExternalStore(taskRun.subscribe, taskRun.get);
}
