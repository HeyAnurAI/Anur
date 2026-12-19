import type { SectionNode } from "../../sections/tree.ts";
import { usageLimit, type RunState } from "./check.ts";
import { next, RUNS_AT_ONCE } from "./next.ts";
import type { EarlierStep } from "./start.ts";

/**
 * A plan's runs, as each host's chats are (desktop's ThreadView, the web's): only what
 * the plan reads of them.
 */
export type RunView = {
  purpose?: string | null | undefined;
  path?: string[] | null | undefined;
  startedAt?: string | null | undefined;
  busy: boolean;
  action?:
    | (Omit<RunState, "outcome" | "limit"> & {
        outcome?: RunState["outcome"] | null | undefined;
        limit?: RunState["limit"] | undefined;
      })
    | null
    | undefined;
  lastReply?: string | null | undefined;
};
type ThreadView = RunView;

/** A plan's step whose tool the agent has but can't use now (38.26). */
export type ToolProblem = {
  path: string[];
  /** The tool as the task names it: "Figma". */
  tool: string;
  why: "sign-in" | "failed";
  /** Where the person signs in, when the host knows it. */
  connect: string | null;
};

/**
 * Execute on a box with tasks under it (38.7): core's `next.plan` picks them in reading
 * order, and each runs as its own Execute, one after another. Whether the next
 * goes on is the run pipeline's Next stage; each gets what the ones before it
 * made (33.4), through its Context stage.
 */
/** A step still to run, with what the person said for it when it was put back. */
export type Step = {
  path: string[];
  waits?: boolean;
  note?: string;
  /** Under a Together box (38.19): its lane. */
  lane?: { group: number; lane: number };
};

type Current = { path: string[]; since: string };

/** One lane of a Together box (38.19): its steps in order, and how its current one stands. */
export type Lane = {
  left: Step[];
  current: Current | null;
  /** Its step ended needing the person or failed: this lane holds, the others run on. */
  held?: boolean;
  /** The person stopped its run: the plan ends once the other lanes do. */
  stopped?: boolean;
};

export type TaskRun = {
  /** Which plan, among several at once (Design - Several Plans). */
  id?: string;
  /** Its runs' chats are private, as the person asked when they pressed Execute. */
  private?: boolean | undefined;
  /**
   * Its next step waits for a free run, since then: the host's runs are all in use. Plans
   * waiting go in the order they began, longest first.
   */
  queued?: string | null;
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
  /** Every step has run: the checklist shows it done until another plan starts. */
  ended?: boolean;
  /** The doc it runs in: it steps only while that doc is open. */
  doc?: string | null;
  /** A Together box's lanes, running at once (38.19); the next sibling waits for all. */
  together?: Lane[] | null;
  /** Tasks whose tool can't be used now (38.26): the plan starts nothing until they're settled. */
  check?: ToolProblem[] | null;
};

/** The steps the plan stands at that wait on the person, in order. */
export function stuck(run: TaskRun | null): { path: string[] }[] {
  if (!run) return [];
  if (run.together)
    return run.together.flatMap((l) => (l.current && l.held ? [{ path: l.current.path }] : []));
  return run.held && run.current ? [{ path: run.current.path }] : [];
}

/** The waiting step a control acts on: the one at `path`, else the first (38.19). */
export function waitingAt(
  run: TaskRun | null,
  path?: readonly string[] | null,
): { path: string[] } | undefined {
  return stuck(run).find((w) => !path || same(w.path, path));
}

/**
 * Whether the plan goes on past a step that ended: ✅ only, or partly done when the step
 * added its tasks under its own box (For each, 38.20), which run next and finish it.
 */
function through(
  action: NonNullable<RunView["action"]>,
  at: readonly string[],
  left: readonly Step[],
): boolean {
  if (next.goesOn(action)) return true;
  return (
    action.outcome?.kind === "partial" &&
    left.some((s) => s.path.length > at.length && same(s.path.slice(0, at.length), at))
  );
}

/** The steps under way now, one or one a lane, with when each started. */
export function currents(run: TaskRun | null): Current[] {
  if (!run) return [];
  if (run.together) return run.together.flatMap((l) => (l.current ? [l.current] : []));
  return run.current ? [run.current] : [];
}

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

/** Held steps a usage limit stopped (38.25), each with when it resets, null when unknown. */
export function limited(
  run: TaskRun | null,
  threads: readonly ThreadView[],
): { path: string[]; resets: string | null }[] {
  if (!run) return [];
  const held = [
    ...(run.together ?? []).flatMap((l) => (l.held && l.current ? [l.current] : [])),
    ...(run.held && run.current ? [run.current] : []),
  ];
  return held.flatMap((c) => {
    const limit = runOf(threads, c.path, c.since)?.action?.limit;
    return limit ? [{ path: c.path, resets: limit.resets }] : [];
  });
}

/**
 * The next move: wait while the current task runs, stop when it ends waiting on
 * the person, blocked or failed, else start the next one; null when it's over.
 */
export function stepTasks(
  run: TaskRun,
  threads: readonly ThreadView[],
  now: string,
  cap = RUNS_AT_ONCE,
): {
  run: TaskRun | null;
  start: string[] | null;
  earlier: EarlierStep[];
  note?: string;
  /** Lanes' steps to start now, each in a tab of its own (38.19). */
  starts?: { path: string[]; note?: string }[];
} {
  if (run.check?.length) return { run, start: null, earlier: run.done ?? [] };
  if (run.together) return stepLanes(run, run.together, threads, now, cap);
  let done = run.done ?? [];
  if (run.current) {
    const cur = run.current;
    const t = runOf(threads, cur.path, cur.since);
    // Not started yet, or its chat gone: wait, held or not.
    if (!t) return { run, start: null, earlier: done };
    // Its run started: no longer waiting for a free one.
    if (run.queued) run = { ...run, queued: null };
    // Working, a reply to a held step included: wait.
    if (t.busy || !t.action || t.action.state === "running")
      return { run, start: null, earlier: done };
    // Stopped by the person: the plan ends there (38.11).
    if (t.action.state === "stopped") return { run: null, start: null, earlier: done };
    // Waiting on the person, or failed: the plan holds on it until it's answered, sent,
    // retried, skipped or done by hand (38.11). A held step goes on only on a run's report.
    if (!through(t.action, cur.path, run.left) || (run.held && !t.action.outcome))
      return { run: run.held ? run : { ...run, held: true }, start: null, earlier: done };
    done = [
      ...done,
      {
        task: cur.path.at(-1) ?? "",
        path: cur.path,
        outcome: t.action.outcome?.kind ?? null,
        note: t.action.outcome?.note ?? t.action.detail,
        reply: t.lastReply ?? "",
      },
    ];
  }
  const [step, ...left] = run.left;
  // A Together box's steps: its lanes start at once, each in order (38.19).
  if (step?.lane) {
    const group = step.lane.group;
    const n = run.left.findIndex((s) => s.lane?.group !== group);
    const inGroup = n < 0 ? run.left : run.left.slice(0, n);
    const lanes: Lane[] = [];
    const ids: number[] = [];
    for (const s of inGroup) {
      const id = s.lane?.lane ?? -1;
      let at = ids.indexOf(id);
      if (at < 0) {
        ids.push(id);
        lanes.push({ left: [], current: null });
        at = lanes.length - 1;
      }
      lanes[at]?.left.push(s);
    }
    const rest = n < 0 ? [] : run.left.slice(n);
    return stepLanes(
      { ...run, left: rest, current: null, held: false, done },
      lanes,
      threads,
      now,
      cap,
    );
  }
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

/** A Together box's lanes stepped (38.19): each lane as a plan of its own, at most `cap` running. */
function stepLanes(
  run: TaskRun,
  lanes: readonly Lane[],
  threads: readonly ThreadView[],
  now: string,
  cap: number,
): ReturnType<typeof stepTasks> {
  const before = run.done ?? [];
  let done = before;
  let running = 0;
  const live = (p: string[]) =>
    threads
      .filter(
        (t) =>
          t.purpose === "build" && same(t.path, p) && (t.busy || t.action?.state === "running"),
      )
      .at(-1);
  // How each lane's step stands now.
  const now1 = lanes.map((l): Lane => {
    if (!l.current || l.stopped) return l;
    const t = runOf(threads, l.current.path, l.current.since);
    if (!t || t.busy || !t.action || t.action.state === "running") return l;
    if (t.action.state === "stopped") return { left: [], current: null, stopped: true };
    if (!through(t.action, l.current.path, l.left) || (l.held && !t.action.outcome))
      return l.held ? l : { ...l, held: true };
    done = [
      ...done,
      {
        task: l.current.path.at(-1) ?? "",
        path: l.current.path,
        outcome: t.action.outcome?.kind ?? null,
        note: t.action.outcome?.note ?? t.action.detail,
        reply: t.lastReply ?? "",
      },
    ];
    return { ...l, current: null, held: false };
  });
  // Lanes whose step runs now, or was started and has no chat yet.
  running = now1.filter((l) => {
    if (!l.current || l.held || l.stopped) return false;
    const t = runOf(threads, l.current.path, l.current.since);
    return !t || t.busy || !t.action || t.action.state === "running";
  }).length;
  // Each free lane's next step, in lane order, while there's room; none past a usage limit,
  // which would stop it too (38.25).
  const capped = limited({ ...run, together: now1 }, threads).length > 0;
  const starts: { path: string[]; note?: string }[] = [];
  const after = now1.map((l): Lane => {
    if (l.current || l.stopped || l.held) return l;
    const [s, ...rest] = l.left;
    if (!s) return l;
    const going = s.waits ? live(s.path) : undefined;
    if (going) {
      running++;
      return { ...l, left: rest, current: { path: s.path, since: going.startedAt ?? now } };
    }
    if (running >= cap || capped) return l;
    running++;
    starts.push({ path: s.path, ...(s.note ? { note: s.note } : {}) });
    return { ...l, left: rest, current: { path: s.path, since: now } };
  });
  // All lanes through: the plan goes on to the next sibling, or ends where a lane was stopped.
  if (after.every((l) => !l.current && !l.left.length)) {
    const out = { ...run, together: null, held: false, done };
    if (after.some((l) => l.stopped)) return { run: null, start: null, earlier: done };
    return stepTasks(out, threads, now, cap);
  }
  const waiting = running === 0 && after.some((l) => l.held);
  // Turned away earlier and every lane's next step started since: no longer waiting for a run.
  const stillQueued =
    !!run.queued && after.some((l) => !l.current && !l.held && !l.stopped && l.left.length > 0);
  if (run.queued && !stillQueued) run = { ...run, queued: null };
  const changed =
    starts.length > 0 ||
    done !== before ||
    waiting !== !!run.held ||
    after.some((l, i) => l !== lanes[i]) ||
    run.together !== lanes;
  return {
    run: changed ? { ...run, together: after, held: waiting, done } : run,
    start: null,
    earlier: done,
    starts,
  };
}

/**
 * Run from here (38.10): the plan's steps from a box on, in reading order. The box runs
 * again even done, unless the tasks under it run for it; a step never runs twice.
 */
export function fromHere(
  plan: readonly {
    index: number;
    path: string[];
    waits: boolean;
    lane?: { group: number; lane: number };
  }[],
  box: { index: number; path: readonly string[] },
  hasTasks: boolean,
): Step[] {
  const from = plan
    .filter((s) => s.index >= box.index)
    .map((s) => ({ path: s.path, waits: s.waits, ...(s.lane ? { lane: s.lane } : {}) }));
  const again = !hasTasks && !from.some((s) => same(s.path, box.path));
  return again ? [{ path: [...box.path], waits: false }, ...from] : from;
}

/** A plan that a new Execute takes over from: one held, ended, or on another doc. */
export function idle(run: TaskRun | null, doc: string | null): boolean {
  return !run || !!run.held || !!run.ended || !!run.check?.length || (!!run.doc && run.doc !== doc);
}

/** Tasks a check before start found can't run now, left out (38.26): the plan runs the rest. */
export function skipChecked(run: TaskRun): TaskRun {
  const out = (p: readonly string[]) => !!run.check?.some((c) => same(c.path, p));
  return {
    ...run,
    left: run.left.filter((l) => !out(l.path)),
    all: (run.all ?? []).filter((p) => !out(p)),
    check: null,
  };
}

/** The check before start as the tools stand now: a task whose tool is ready goes ahead. */
export function recheck(run: TaskRun, still: readonly ToolProblem[]): TaskRun {
  const left = (run.check ?? []).filter((c) => still.some((s) => same(s.path, c.path)));
  return left.length === (run.check?.length ?? 0)
    ? run
    : { ...run, check: left.length ? left : null };
}

/** A held step run again, as it was (38.11): it starts anew, first of what's left. */
export function retryStep(run: TaskRun, path?: readonly string[]): TaskRun {
  if (run.together)
    return inLane(run, path, (l) =>
      l.held && l.current
        ? { ...l, left: [{ path: l.current.path }, ...l.left], current: null, held: false }
        : l,
    );
  return run.current
    ? { ...run, left: [{ path: run.current.path }, ...run.left], current: null, held: false }
    : run;
}

/**
 * A held step left behind, skipped or done by hand (38.11): the plan goes on with the next,
 * which gets the person's note as this step's report.
 */
export function passStep(
  run: TaskRun,
  how: "skipped" | "done",
  note: string,
  path?: readonly string[],
): TaskRun {
  const at = run.together
    ? stuck(run).find((x) => !path || same(x.path, path))?.path
    : run.current?.path;
  if (!at) return run;
  const step: EarlierStep = {
    // No path: a skip's line reads skipped from its ❌, never as nothing to do.
    task: at.at(-1) ?? "",
    outcome: how === "done" ? "done" : "nothing",
    note: note || (how === "done" ? "Done by hand." : "Skipped."),
    reply: "",
  };
  if (run.together) {
    const out = inLane(run, at, (l) => ({ ...l, current: null, held: false }));
    return { ...out, done: [...(run.done ?? []), step] };
  }
  return {
    ...run,
    current: null,
    held: false,
    done: [...(run.done ?? []), step],
  };
}

/**
 * Tasks a step added under its own box (38.20, For each): they run next, in order, before
 * the rest; in a lane, next in that lane. `under` gives a box's plan below it, as next.plan does.
 */
export function addSteps(run: TaskRun, under: (path: string[]) => Step[]): TaskRun {
  const all = run.all ?? [];
  const known = (p: string[]) =>
    all.some((x) => same(x, p)) ||
    run.left.some((l) => same(l.path, p)) ||
    currents(run).some((c) => same(c.path, p));
  const fresh = (c: Current) => under(c.path).filter((s) => !known(s.path));
  if (run.together) {
    const adds = run.together.map((l) => (l.current ? fresh(l.current) : []));
    if (adds.every((x) => !x.length)) return run;
    const together = run.together.map((l, i) => ({
      ...l,
      left: [...(adds[i] ?? []), ...l.left],
    }));
    return { ...run, together, all: [...all, ...adds.flat().map((s) => s.path)] };
  }
  const add = run.current ? fresh(run.current) : [];
  if (!add.length) return run;
  return { ...run, left: [...add, ...run.left], all: [...all, ...add.map((s) => s.path)] };
}

/**
 * Whether a step of the plan is cancelled now: it or a box above it ❌, at or under the plan's
 * own box. A ❌ above the box Execute was pressed on doesn't count, as it didn't when it began.
 */
export function cancelledIn(
  run: TaskRun,
  sections: readonly SectionNode[],
): (path: readonly string[]) => boolean {
  const box = run.box ?? null;
  const out = sections.filter(
    (s) =>
      s.marks?.status === "cancelled" &&
      (box ? s.path.length >= box.length && same(box, s.path.slice(0, box.length)) : true),
  );
  return (path) =>
    out.some((c) =>
      box
        ? c.path.length <= path.length && same(c.path, path.slice(0, c.path.length))
        : same(c.path, path),
    );
}

/** Steps still to start that `out` says go, a lane's too, and their tool checks: a task marked ❌ while the plan runs. */
export function dropSteps(run: TaskRun, out: (path: readonly string[]) => boolean): TaskRun {
  const keep = (l: readonly Step[]) => l.filter((s) => !out(s.path));
  const left = keep(run.left);
  const together = run.together?.map((l) => ({ ...l, left: keep(l.left) }));
  const check = run.check?.filter((c) => !out(c.path));
  const same =
    left.length === run.left.length &&
    (run.together ?? []).every((l, i) => l.left.length === together?.[i]?.left.length) &&
    (check?.length ?? 0) === (run.check?.length ?? 0);
  if (same) return run;
  return {
    ...run,
    left,
    ...(together ? { together } : {}),
    ...(run.check ? { check: check?.length ? check : null } : {}),
  };
}

/** A step whose start was refused holds there, never waiting on a chat that won't come. */
export function holdAt(run: TaskRun, path: readonly string[]): TaskRun {
  if (run.together)
    return {
      ...run,
      together: run.together.map((l) =>
        l.current && same(l.current.path, path) ? { ...l, held: true } : l,
      ),
    };
  return run.current && same(run.current.path, path) ? { ...run, held: true } : run;
}

/**
 * A step whose start the host turned away, every run in use (Design - Several Plans): back at
 * the front of its plan or lane, and the plan waiting for a free run since it first waited.
 */
export function requeue(
  run: TaskRun,
  path: readonly string[],
  now: string,
  /** What the person said for it, kept for when it starts. */
  note?: string,
): TaskRun {
  const back: Step = { path: [...path], ...(note ? { note } : {}) };
  const queued = run.queued ?? now;
  if (run.together)
    return {
      ...run,
      queued,
      together: run.together.map((l) =>
        l.current && same(l.current.path, path)
          ? { ...l, current: null, left: [back, ...l.left] }
          : l,
      ),
    };
  return run.current && same(run.current.path, path)
    ? { ...run, queued, current: null, left: [back, ...run.left] }
    : run;
}

/** The steps a plan waiting for a free run would start next: its own, or each free lane's. */
export function queuedNext(run: TaskRun): string[][] {
  if (!run.queued) return [];
  if (run.together)
    return run.together.flatMap((l) =>
      !l.current && !l.held && l.left[0] ? [l.left[0].path] : [],
    );
  return !run.current && run.left[0] ? [run.left[0].path] : [];
}

/** A change to the lane whose step waits at `path`, or the first that waits. */
function inLane(run: TaskRun, path: readonly string[] | undefined, f: (l: Lane) => Lane): TaskRun {
  const lanes = run.together ?? [];
  const i = lanes.findIndex((l) => !!l.current && l.held && (!path || same(l.current.path, path)));
  if (i < 0) return run;
  return { ...run, together: lanes.map((l, k) => (k === i ? f(l) : l)), held: false };
}

/** One line of a plan's checklist (38.10): a step, how far in, and how it stands. */
export type PlanLine = {
  path: string[];
  depth: number;
  state:
    "todo" | "running" | "needs" | "failed" | "limit" | "queued" | "done" | "skipped" | "section";
  current: boolean;
  /** A usage limit stopped it (38.25): when it resets, null when unknown. */
  resets?: string | null;
};

/** The plan's steps as its checklist shows them, from the doc's marks and the running step. */
export function planLines(
  run: TaskRun,
  sections: readonly SectionNode[],
  threads: readonly ThreadView[],
): PlanLine[] {
  const now = currents(run);
  const waits = stuck(run);
  const next = queuedNext(run);
  const cut = cancelledIn(run, sections);
  // Steps the plan ran that found nothing to do: through, though their box keeps its mark.
  const idle = (run.done ?? []).filter((d) => d.outcome === "nothing" && d.path);
  const all = run.all ?? [
    ...now.map((c) => c.path),
    ...(run.together ?? []).flatMap((l) => l.left.map((x) => x.path)),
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
    const at = now.find((c) => same(c.path, path));
    const current = !!at;
    const wait = waits.find((w) => same(w.path, path));
    const status = sections.find((s) => same(s.path, path))?.marks?.status;
    const t = at ? runOf(threads, path, at.since) : undefined;
    const busy = !!t && (t.busy || t.action?.state === "running");
    const state: PlanLine["state"] =
      !current && next.some((q) => same(q, path))
        ? "queued"
        : current && (busy || (!t && !wait))
          ? "running"
          : current && wait && t?.action?.limit
            ? "limit"
            : current && wait
              ? t?.action?.state === "failed" || t?.action?.outcome?.kind === "blocked"
                ? "failed"
                : "needs"
              : status === "done"
                ? "done"
                : status === "cancelled" || cut(path)
                  ? "skipped"
                  : idle.some((d) => d.path && same(d.path, path))
                    ? "done"
                    : status === "blocked"
                      ? "failed"
                      : "todo";
    const depth = Math.max(0, path.length - 1 - base);
    lines.push(
      state === "limit"
        ? { path, depth, state, current, resets: t?.action?.limit?.resets ?? null }
        : { path, depth, state, current },
    );
  }
  return lines;
}

/** The plan's checklist folded to one line (38.10): "Launch week · 3 of 5 · Cover needs you". */
export function planSummary(name: string, all: readonly PlanLine[]): string {
  const lines = all.filter((l) => l.state !== "section");
  const ended = lines.filter((l) => l.state === "done" || l.state === "skipped").length;
  // One waiting on the person comes first; else what runs, several at once by name.
  const at =
    lines.find(
      (l) => l.current && (l.state === "needs" || l.state === "failed" || l.state === "limit"),
    ) ?? lines.find((l) => l.current);
  const step =
    at?.state === "running"
      ? lines
          .filter((l) => l.current && l.state === "running")
          .map((l) => l.path.at(-1) ?? "")
          .join(", ")
      : (at?.path.at(-1) ?? "");
  const how =
    at?.state === "needs"
      ? `${step} needs you`
      : at?.state === "failed"
        ? `${step} failed`
        : at?.state === "limit"
          ? at.resets
            ? `Usage limit · starts again ${usageLimit.when(at.resets)}`
            : `${step} hit the usage limit`
          : at?.state === "running"
            ? step
            : ended === lines.length
              ? "done"
              : lines.some((l) => l.state === "queued")
                ? "Waits for a free run"
                : "";
  return [name, `${String(ended)} of ${String(lines.length)}`, how].filter(Boolean).join(" · ");
}

/** Every heading path a plan holds: its box, its steps, the lanes' and the check's. */
export function pathsOf(run: TaskRun): string[][] {
  return [
    ...(run.box ? [run.box] : []),
    ...(run.all ?? []),
    ...run.left.map((l) => l.path),
    ...(run.current ? [run.current.path] : []),
    ...(run.together ?? []).flatMap((l) => [
      ...l.left.map((x) => x.path),
      ...(l.current ? [l.current.path] : []),
    ]),
    ...(run.check ?? []).map((c) => c.path),
  ];
}

/**
 * The plan with its headings renamed or moved (38.8): `to` gives a path's place now, found by
 * its section's ID, or null where it's gone or unchanged, which keeps the path as it was.
 */
export function remap(run: TaskRun, to: (path: readonly string[]) => string[] | null): TaskRun {
  const at = (p: string[]) => to(p) ?? p;
  const step = <S extends { path: string[] }>(x: S): S => ({ ...x, path: at(x.path) });
  return {
    ...run,
    ...(run.box ? { box: at(run.box) } : {}),
    ...(run.all ? { all: run.all.map(at) } : {}),
    left: run.left.map(step),
    current: run.current ? step(run.current) : null,
    ...(run.together
      ? {
          together: run.together.map((l) => ({
            ...l,
            left: l.left.map(step),
            current: l.current ? step(l.current) : null,
          })),
        }
      : {}),
    ...(run.check ? { check: run.check.map(step) } : {}),
    ...(run.done ? { done: run.done.map((d) => (d.path ? { ...d, path: at(d.path) } : d)) } : {}),
  };
}
