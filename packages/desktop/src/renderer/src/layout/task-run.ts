import { next, type EarlierStep, type SectionNode } from "@anur/core";
import { useSyncExternalStore } from "react";
import type { ThreadView } from "../../../shared/ipc-contract.ts";

/**
 * Execute on a box with tasks under it (38.7): core's `next.plan` picks them in reading
 * order, and each runs as its own Execute, one after another. Whether the next
 * goes on is the run pipeline's Next stage; each gets what the ones before it
 * made (33.4), through its Context stage.
 */
/** A step still to run: Ask me stops before it (38.22) until Go, which may bring a note. */
export type Step = { path: string[]; waits?: boolean; ask?: boolean; go?: boolean; note?: string };

export type TaskRun = {
  /** The tasks still to start, by heading path, in reading order; `waits` on one in progress. */
  left: Step[];
  /** The one running: its path, and when it was started, to find its chat. */
  current: { path: string[]; since: string } | null;
  /** The tasks that have run, in order, and what each made. */
  done?: EarlierStep[];
  /** The box Execute ran on, and every step in its order, for the plan's checklist (38.10). */
  box?: string[] | null;
  all?: string[][];
  /** The current step ended waiting on the person or failed: the plan holds on it (38.11). */
  held?: boolean;
  /** The current step is an Ask me one, not started: it waits for Go or Skip (38.22). */
  asking?: boolean;
  /** Every step has run: the checklist shows it done until another plan starts. */
  ended?: boolean;
  /** The doc it runs in: it steps only while that doc is open. */
  doc?: string | null;
};

const same = (a: readonly string[] | null | undefined, b: readonly string[]) =>
  !!a && a.length === b.length && a.every((x, i) => x === b[i]);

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
): { run: TaskRun | null; start: string[] | null; earlier: EarlierStep[]; note?: string } {
  let done = run.done ?? [];
  if (run.asking && run.current) {
    // Stopped before an Ask me step: nothing of it runs before Go. One the person ran
    // themselves since (Execute on it) is their Go: the plan follows that run.
    if (!runOf(threads, run.current.path, run.current.since))
      return { run, start: null, earlier: done };
    run = { ...run, asking: false, held: false };
  }
  if (run.current) {
    const t = runOf(threads, run.current.path, run.current.since);
    // Not started yet, or its chat gone: wait, held or not.
    if (!t) return { run, start: null, earlier: done };
    // Working, a reply to a held step included: wait.
    if (t.busy || !t.action || t.action.state === "running")
      return { run, start: null, earlier: done };
    // Stopped by the person: the plan ends there (38.11).
    if (t.action.state === "stopped") return { run: null, start: null, earlier: done };
    // Waiting on the person, or failed: the plan holds on it until it's answered, sent,
    // retried, skipped or done by hand (38.11). A held step goes on only on a run's report.
    if (!next.goesOn(t.action) || (run.held && !t.action.outcome))
      return { run: run.held ? run : { ...run, held: true }, start: null, earlier: done };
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
  // The last step done: the plan stays, done, for its checklist to say so (38.10).
  if (!step)
    return {
      run: { ...run, left: [], current: null, held: false, done, ended: true },
      start: null,
      earlier: done,
    };
  // In progress with a run going now: the plan waits on that run, never starts it twice (38.7).
  const live = step.waits
    ? threads
        .filter(
          (t) =>
            t.purpose === "build" &&
            same(t.path, step.path) &&
            (t.busy || t.action?.state === "running"),
        )
        .at(-1)
    : undefined;
  // Ask me stops before it, unless a run of it is going already, which the plan waits on.
  if (step.ask && !step.go && !live)
    return {
      run: {
        ...run,
        left,
        current: { path: step.path, since: now },
        held: true,
        asking: true,
        done,
      },
      start: null,
      earlier: done,
    };
  if (live)
    return {
      run: {
        ...run,
        left,
        current: { path: step.path, since: live.startedAt ?? now },
        held: false,
        done,
      },
      start: null,
      earlier: done,
    };
  return {
    run: { ...run, left, current: { path: step.path, since: now }, held: false, done },
    start: step.path,
    earlier: done,
    ...(step.note ? { note: step.note } : {}),
  };
}

/**
 * Run from here (38.10): the plan's steps from a box on, in reading order. The box runs
 * again even done, unless the tasks under it run for it; a step never runs twice.
 */
export function fromHere(
  plan: readonly { index: number; path: string[]; waits: boolean; ask?: boolean }[],
  box: { index: number; path: readonly string[] },
  hasTasks: boolean,
): Step[] {
  // The box asked for runs at once; an Ask me step after it still stops (38.22).
  const from = plan
    .filter((s) => s.index >= box.index)
    .map((s) => ({ path: s.path, waits: s.waits, ask: !!s.ask && s.index !== box.index }));
  const again = !hasTasks && !from.some((s) => same(s.path, box.path));
  return again ? [{ path: [...box.path], waits: false }, ...from] : from;
}

/** A plan that a new Execute takes over from: one held, ended, or on another doc. */
export function idle(run: TaskRun | null, doc: string | null): boolean {
  return !run || !!run.held || !!run.ended || (!!run.doc && run.doc !== doc);
}

/** A held step run again, as it was (38.11): it starts anew, first of what's left. */
export function retryStep(run: TaskRun): TaskRun {
  return run.current && !run.asking
    ? { ...run, left: [{ path: run.current.path }, ...run.left], current: null, held: false }
    : run;
}

/**
 * A held step left behind, skipped or done by hand (38.11): the plan goes on with the next,
 * which gets the person's note as this step's report.
 */
export function passStep(run: TaskRun, how: "skipped" | "done", note: string): TaskRun {
  if (!run.current) return run;
  const step: EarlierStep = {
    task: run.current.path.at(-1) ?? "",
    outcome: how === "done" ? "done" : "nothing",
    note: note || (how === "done" ? "Done by hand." : "Skipped."),
    reply: "",
  };
  return {
    ...run,
    current: null,
    held: false,
    asking: false,
    done: [...(run.done ?? []), step],
  };
}

/** Go on an Ask me step (38.22): it runs now, with what the person said before Go. */
export function goStep(run: TaskRun, note: string): TaskRun {
  if (!run.asking || !run.current) return run;
  const step: Step = {
    path: run.current.path,
    go: true,
    ...(note.trim() ? { note: note.trim() } : {}),
  };
  return { ...run, left: [step, ...run.left], current: null, held: false, asking: false };
}

/** One line of a plan's checklist (38.10): a step, how far in, and how it stands. */
export type PlanLine = {
  path: string[];
  depth: number;
  state: "todo" | "running" | "asks" | "needs" | "failed" | "done" | "skipped" | "section";
  current: boolean;
};

/** The plan's steps as its checklist shows them, from the doc's marks and the running step. */
export function planLines(
  run: TaskRun,
  sections: readonly SectionNode[],
  threads: readonly ThreadView[],
): PlanLine[] {
  const all = run.all ?? [
    ...(run.current ? [run.current.path] : []),
    ...run.left.map((l) => l.path),
  ];
  const base = run.box?.length ?? Math.min(...all.map((p) => p.length - 1));
  const lines: PlanLine[] = [];
  const shown = new Set<string>();
  for (const path of all) {
    // The sections it sits in, once each, as lines of their own (mock frame 6).
    for (let n = base + 1; n < path.length; n++) {
      const at = path.slice(0, n);
      const key = at.join("\u0000");
      const s = sections.find((x) => same(x.path, at));
      if (shown.has(key) || !s || s.marks?.status) continue;
      shown.add(key);
      lines.push({ path: at, depth: Math.max(0, n - 1 - base), state: "section", current: false });
    }
    const current = !!run.current && same(run.current.path, path);
    const status = sections.find((s) => same(s.path, path))?.marks?.status;
    const t = current && run.current ? runOf(threads, path, run.current.since) : undefined;
    const busy = !!t && (t.busy || t.action?.state === "running");
    const state: PlanLine["state"] =
      current && run.asking
        ? "asks"
        : current && (busy || (!t && !run.held))
          ? "running"
          : current && run.held
            ? t?.action?.state === "failed" || t?.action?.outcome?.kind === "blocked"
              ? "failed"
              : "needs"
            : status === "done"
              ? "done"
              : status === "cancelled"
                ? "skipped"
                : status === "blocked"
                  ? "failed"
                  : "todo";
    lines.push({ path, depth: Math.max(0, path.length - 1 - base), state, current });
  }
  return lines;
}

/** The plan's checklist folded to one line (38.10): "Launch week · 3 of 5 · Cover needs you". */
export function planSummary(name: string, all: readonly PlanLine[]): string {
  const lines = all.filter((l) => l.state !== "section");
  const ended = lines.filter((l) => l.state === "done" || l.state === "skipped").length;
  const at = lines.find((l) => l.current);
  const step = at?.path.at(-1) ?? "";
  const how =
    at?.state === "asks"
      ? `${step} asks you`
      : at?.state === "needs"
        ? `${step} needs you`
        : at?.state === "failed"
          ? `${step} failed`
          : at?.state === "running"
            ? step
            : ended === lines.length
              ? "done"
              : "";
  return [name, `${String(ended)} of ${String(lines.length)}`, how].filter(Boolean).join(" · ");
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
