import type { SectionNode } from "@anur/core";
import { useSyncExternalStore } from "react";
import type { ThreadView } from "../../../shared/ipc-contract.ts";

/**
 * Execute on a box with tasks under it (smart map 31.8): its tasks still ◌ run
 * one after another, top to bottom, each as its own Execute. A task that ends
 * waiting on the person, blocked or failed stops the rest, so none runs past it.
 */
export type TaskRun = {
  /** The tasks still to start, by heading path, in the doc's order. */
  left: string[][];
  /** The one running: its path, and when it was started, to find its chat. */
  current: { path: string[]; since: string } | null;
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
): { run: TaskRun | null; start: string[] | null } {
  if (run.current) {
    const t = runOf(threads, run.current.path, run.current.since);
    // Not started yet, or still working: wait.
    if (!t || t.busy || !t.action || t.action.state === "running") return { run, start: null };
    const outcome = t.action.outcome?.kind;
    const stop =
      outcome === "needs_you" ||
      outcome === "blocked" ||
      t.action.state === "failed" ||
      t.action.state === "stopped" ||
      (!outcome && t.action.state === "needs");
    if (stop) return { run: null, start: null };
  }
  const [next, ...left] = run.left;
  if (!next) return { run: null, start: null };
  return { run: { left, current: { path: next, since: now } }, start: next };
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
