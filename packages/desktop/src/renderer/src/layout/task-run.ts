import { next, type EarlierStep, type SectionNode } from "@anur/core";
import { useSyncExternalStore } from "react";
import type { ThreadView } from "../../../shared/ipc-contract.ts";

/**
 * Execute on a box with tasks under it (smart map 31.8): its tasks still ◌ run
 * one after another, top to bottom, each as its own Execute. Whether the next
 * goes on is the run pipeline's Next stage; each gets what the ones before it
 * made (33.4), through its Context stage.
 */
export type TaskRun = {
  /** The tasks still to start, by heading path, in the doc's order. */
  left: string[][];
  /** The one running: its path, and when it was started, to find its chat. */
  current: { path: string[]; since: string } | null;
  /** The tasks that have run, in order, and what each made. */
  done?: EarlierStep[];
};

const same = (a: readonly string[] | null | undefined, b: readonly string[]) =>
  !!a && a.length === b.length && a.every((x, i) => x === b[i]);

/** A box's tasks: the boxes right under it with a status, and those still ◌. */
export function tasksUnder(
  sections: readonly SectionNode[],
  box: readonly string[],
): { all: SectionNode[]; waiting: SectionNode[] } {
  const all = sections.filter(
    (s) =>
      s.path.length === box.length + 1 &&
      same(s.path.slice(0, box.length), box) &&
      !!s.marks?.status,
  );
  return { all, waiting: all.filter((s) => s.marks?.status === "pending") };
}

/** Only tasks run (38.30): a task, or a box with a task anywhere under it; a plain box gets Plan. */
export function canExecute(sections: readonly SectionNode[], box: readonly string[]): boolean {
  return sections.some(
    (s) =>
      !!s.marks?.status && s.path.length >= box.length && same(s.path.slice(0, box.length), box),
  );
}

/** The Execute that runs `path`, started at or after `since`. */
export function runOf(threads: readonly ThreadView[], path: string[], since: string) {
  return threads
    .filter((t) => t.purpose === "build" && same(t.path, path) && (t.startedAt ?? "") >= since)
    .sort((a, b) => (a.startedAt ?? "").localeCompare(b.startedAt ?? ""))
    .at(-1);
}

/**
 * The next move: wait while the current task runs, stop when it ends waiting on
 * the person, blocked or failed, else start the next one; null when it's over.
 */
export function stepTasks(
  run: TaskRun,
  threads: readonly ThreadView[],
  now: string,
): { run: TaskRun | null; start: string[] | null; earlier: EarlierStep[] } {
  let done = run.done ?? [];
  if (run.current) {
    const t = runOf(threads, run.current.path, run.current.since);
    // Not started yet, or still working: wait.
    if (!t || t.busy || !t.action || t.action.state === "running")
      return { run, start: null, earlier: done };
    if (!next.goesOn(t.action)) return { run: null, start: null, earlier: done };
    done = [
      ...done,
      {
        task: run.current.path.at(-1) ?? "",
        outcome: t.action.outcome?.kind ?? null,
        note: t.action.outcome?.note ?? t.action.detail,
        reply: t.lastReply ?? "",
      },
    ];
  }
  const [step, ...left] = run.left;
  if (!step) return { run: null, start: null, earlier: done };
  return { run: { left, current: { path: step, since: now }, done }, start: step, earlier: done };
}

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
