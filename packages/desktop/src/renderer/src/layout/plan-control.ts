import { next, samePath, tasksUnder, type EarlierStep, type SectionTree } from "@anur/core";
import type { ThreadView } from "../../../shared/ipc-contract.ts";
import {
  addSteps,
  currents,
  fromHere,
  goStep,
  going,
  holdAt,
  holding,
  limited,
  passStep,
  pathsOf,
  remap,
  retryStep,
  stepTasks,
  stuck,
  waitingAt,
  type Step,
  type TaskRun,
} from "./task-run.ts";
import { toolProblems, type ToolState } from "./tool-check.ts";

/**
 * A window's plan decisions, apart from React (Design - Several Plans, PR 1): each takes the
 * plan as it is and what it needs to know, and gives the plan after, what to say on the map,
 * and what to start or stop. Think does the doing: starting runs, writing, tabs.
 */

/** What a decision says where the person looks: the map's note, and voice. */
export type Said = string[];

/** A box to start a step on, as the map's tree has it. */
export type At = { index: number; path: string[] };

const key = (p: readonly string[]) => p.join("\u0000");

/**
 * Execute on a box with tasks under it (38.7): a new plan beside the doc's others (Design -
 * Several Plans), of the box's tasks no plan holds yet. The doc's ended plans go.
 */
export function executeBox(
  list: readonly TaskRun[],
  o: {
    id: string;
    doc: string;
    text: string;
    tree: SectionTree;
    box: string[];
    tools: readonly ToolState[];
  },
): {
  plans: TaskRun[];
  says: Said;
  /** The plan to bring forward: the new one, or the one already running the box's tasks. */
  focus: string | null;
  changed: boolean;
  /** Plans under the box it took in (mock frame 4): their tabs fold into its. */
  took?: string[];
} {
  const mine = going(list, o.doc);
  // Plans running under this box are taken in (mock frame 4), each a lane of the new plan as it
  // stands; its other tasks run after them, in reading order.
  const inside = (p: TaskRun) =>
    !!p.box && p.box.length > o.box.length && o.box.every((x, i) => p.box?.[i] === x);
  const under = mine.filter(inside);
  if (under.length) return takeIn(list, under, o);
  const queued = (p: string[]) =>
    mine.some(
      (r) =>
        currents(r).some((c) => samePath(c.path, p)) ||
        r.left.some((l) => samePath(l.path, p)) ||
        !!r.together?.some((l) => l.left.some((x) => samePath(x.path, p))),
    );
  const steps = next.plan(o.text, o.tree, o.box).filter((s) => !queued(s.path));
  if (steps.length === 0) {
    const plan = holding(mine, o.box, o.doc);
    const waits = plan && (stuck(plan).length > 0 || !!plan.check?.length);
    return {
      plans: [...list],
      says: [
        waits
          ? `“${o.box.at(-1) ?? ""}” waits on you: answer it in its plan's tab.`
          : `Nothing left to run under “${o.box.at(-1) ?? ""}”: its tasks are done or under way.`,
      ],
      focus: plan?.id ?? holding(list, o.box, o.doc)?.id ?? null,
      changed: false,
    };
  }
  const left: Step[] = steps.map((s) => ({
    path: s.path,
    waits: s.waits,
    ask: s.ask,
    ...(s.lane ? { lane: s.lane } : {}),
  }));
  // A task whose tool the agent has but can't use now stops it before it starts (38.26).
  const problems = toolProblems(left, o.tools);
  const first = problems[0];
  const says: Said = first
    ? [
        `“${o.box.at(-1) ?? ""}” waits to start: ${first.tool} ${first.why === "sign-in" ? "needs sign-in" : "isn't working"}.`,
      ]
    : [];
  const run: TaskRun = {
    id: o.id,
    left,
    current: null,
    box: o.box,
    all: left.map((l) => l.path),
    doc: o.doc,
    ...(problems.length ? { check: problems } : {}),
  };
  return {
    plans: [...list.filter((p) => !(p.ended && p.doc === o.doc)), run],
    says,
    focus: o.id,
    changed: true,
  };
}

/**
 * The plan's next move (38.7): an Ask me step whose box is gone passed by, tasks a step added
 * taken in (38.20), then core's step. What starts, each with its box; a step whose box is gone
 * holds the plan there, and a plain step whose box is gone ends it.
 */
export function tick(
  run: TaskRun | null,
  o: {
    doc: string | null;
    tree: SectionTree | null;
    /** The doc's text, read only when a step's added tasks are looked for. */
    text: () => string;
    threads: readonly ThreadView[];
    now: string;
    cap: number;
  },
): {
  run: TaskRun | null;
  changed: boolean;
  says: Said;
  /** Nothing started or done yet: a new plan, whose tab is none of an earlier one's. */
  fresh: boolean;
  starts: { at: At; note?: string }[];
  start: { at: At; note?: string } | null;
  earlier: EarlierStep[];
} {
  const none = {
    run,
    changed: false,
    says: [],
    fresh: false,
    starts: [],
    start: null,
    earlier: [],
  };
  // Only on its own doc, where its chats and boxes are; a finished one waits for the next.
  if (!run || run.ended || (run.doc && run.doc !== o.doc)) return none;
  const fresh = !run.done?.length && !currents(run).length && !run.together;
  const tree = o.tree;
  // An Ask me step whose box is gone (renamed or deleted): passed by, said on the map.
  const gone = stuck(run).find(
    (w) => w.asking && tree && !tree.sections.some((s) => samePath(s.path, w.path)),
  );
  if (gone)
    return {
      ...none,
      fresh,
      changed: true,
      run: passStep(run, "skipped", "Its box is gone.", gone.path),
      says: [`“${gone.path.at(-1) ?? ""}” is gone from the map, so the plan went on without it.`],
    };
  // Tasks a running step added under its own box run after it (38.20).
  // As the plan would take them: cancelled branches cut, Ask me kept (no lane inside one).
  const grown = tree
    ? addSteps(run, (p) =>
        next
          .plan(o.text(), tree, p)
          .filter((s) => !samePath(s.path, p))
          .map((s) => ({ path: s.path, waits: s.waits, ask: s.ask })),
      )
    : run;
  if (grown !== run) return { ...none, fresh, changed: true, run: grown };
  const step = stepTasks(run, o.threads, o.now, o.cap);
  if (step.run === run) return { ...none, fresh };
  let after = step.run;
  const says: Said = [];
  // Stopped before an Ask me step (38.22): said where the person looks, map and voice.
  const wasAsking = stuck(run).filter((w) => w.asking);
  const asks = stuck(after).find(
    (w) => w.asking && !wasAsking.some((x) => samePath(x.path, w.path)),
  );
  if (asks) says.push(`“${asks.path.at(-1) ?? ""}” asks you first: Go or Skip in its panel.`);
  const nodeOf = (p: readonly string[]) => tree?.sections.find((x) => samePath(x.path, p));
  // A Together box's lanes (38.19): each step in a tab of its own, behind the one in front.
  const starts: { at: At; note?: string }[] = [];
  for (const s of step.starts ?? []) {
    const n = nodeOf(s.path);
    if (!n) {
      if (after) after = holdAt(after, s.path);
      continue;
    }
    starts.push({ at: { index: n.index, path: n.path }, ...(s.note ? { note: s.note } : {}) });
  }
  let start: { at: At; note?: string } | null = null;
  if (step.start) {
    const n = nodeOf(step.start);
    if (!n) after = null;
    else
      start = { at: { index: n.index, path: n.path }, ...(step.note ? { note: step.note } : {}) };
  }
  return { run: after, changed: true, says, fresh, starts, start, earlier: step.earlier };
}

/**
 * A lone Execute whose own chat added tasks under its box, one per item of a list (38.20):
 * when it ended well, they run as a plan of their own. Null when there's nothing to run, or
 * when the chat was a plan's own step, whose plan took its tasks.
 */
export function adoptAdded(
  list: readonly TaskRun[],
  t: ThreadView,
  o: { id: string; doc: string; text: string; tree: SectionTree },
): TaskRun | null {
  const at = t.path;
  if (!at || !t.action || !next.goesOn(t.action)) return null;
  if (holding(list, at, o.doc)) return null;
  const proposed = t.items.some(
    (x) => x.kind === "options" && !x.box && x.options.some((opt) => opt.task),
  );
  if (!proposed) return null;
  const left = next
    .plan(o.text, o.tree, at)
    .filter((s) => !samePath(s.path, at) && !holding(list, s.path, o.doc))
    .map((s) => ({ path: s.path, waits: s.waits, ask: s.ask }));
  if (!left.length) return null;
  return { id: o.id, left, current: null, box: at, all: left.map((l) => l.path), doc: o.doc };
}

/**
 * Run from here (38.10): a task and every task after it in its plan, to the plan's end. The
 * plan that holds it is replaced, and what runs in it now stops first, a lane's each, so no
 * step goes on untracked; a task in no plan starts one of its own.
 */
export function runFromHere(
  list: readonly TaskRun[],
  path: string[],
  o: {
    id: string;
    doc: string;
    text: string;
    tree: SectionTree;
    /** The step's latest run, when one is going. */
    busy: (path: readonly string[]) => ThreadView | undefined;
  },
): { run: TaskRun; stop: string[] } | null {
  const node = o.tree.sections.find((s) => samePath(s.path, path));
  if (!node || path.length < 2) return null;
  const was = holding(going(list, o.doc), path, o.doc);
  // Its plan: the one that holds it, else the box under the title it sits in.
  const box = was?.box ?? path.slice(0, 2);
  const stop: string[] = [];
  const stopping: string[][] = [];
  for (const c of currents(was)) {
    const busy = o.busy(c.path);
    if (!busy) continue;
    stopping.push(c.path);
    stop.push(busy.id);
  }
  // It and every step after it in reading order, each kept waiting on a run of its own
  // that's going; it runs again even done, unless its tasks run for it.
  // A step whose run is stopping runs again, never waiting on that run (38.19).
  const others = going(list, o.doc).filter((p) => p.id !== was?.id);
  const left = fromHere(
    next.plan(o.text, o.tree, box),
    node,
    tasksUnder(o.tree.sections, node).length > 0,
  )
    // A step another plan holds runs there, never twice (Design - Several Plans).
    .filter((l) => !holding(others, l.path, o.doc))
    .map((l) =>
      l.waits && stopping.some((p) => samePath(p, l.path)) ? { ...l, waits: false } : l,
    );
  if (!left.length) return null;
  return {
    run: {
      id: was?.id ?? o.id,
      left,
      current: null,
      box,
      all: left.map((l) => l.path),
      doc: o.doc,
    },
    stop,
  };
}

/** Why a waiting step can't take this control now; null when it can (38.11, 38.22). */
export function whyHeld(
  run: TaskRun | null,
  kind: "retry" | "skip" | "done" | "go",
  path: readonly string[] | null | undefined,
  o: { doc: string | null; busy: (path: readonly string[]) => boolean },
): string | null {
  // The step this control is for, among lanes held and asking at once (38.19).
  const w = waitingAt(run, path, kind === "go" ? true : kind === "skip" ? undefined : false);
  if (!run || !w) {
    const any = waitingAt(run, path);
    if (kind === "go") return "No step is waiting for a Go.";
    if (any?.asking) return "It hasn't run yet: say go, or skip it.";
    return "No step is waiting.";
  }
  if (!o.doc || (run.doc && run.doc !== o.doc))
    return `Open ${run.doc ?? "its doc"} to answer its waiting step.`;
  if (o.busy(w.path)) return "Its chat is working; wait for it to finish.";
  return null;
}

/** Skip or I did it on a waiting step: the plan after, and the status and line to write. */
export function passed(
  run: TaskRun,
  how: "skipped" | "done",
  note: string,
  path: readonly string[] | null | undefined,
  now: Date,
): { run: TaskRun; section: string[]; status: "done" | "cancelled"; result: string } | null {
  const w = waitingAt(run, path, how === "done" ? false : undefined);
  if (!w) return null;
  return {
    run: passStep(run, how, note, w.path),
    section: w.path,
    status: how === "done" ? "done" : "cancelled",
    result: next.passed(how, note, now),
  };
}

/** Retry on a held step: the plan after, or null when none waits. */
export function retried(run: TaskRun, path: readonly string[] | null | undefined) {
  const w = waitingAt(run, path, false);
  return w ? retryStep(run, w.path) : null;
}
/** Go on an Ask me step, with what the person typed first: the plan after, or null. */
export function goNow(run: TaskRun, note: string, path: readonly string[] | null | undefined) {
  const w = waitingAt(run, path, true);
  return w ? goStep(run, note, w.path) : null;
}

/**
 * Steps a usage limit stopped start again at their reset (38.25), earliest first; one with no
 * time, or limited again with no later reset, waits for Retry, so it never loops. `retriedAt`
 * is each step's reset already retried, by path.
 */
export function nextReset(
  run: TaskRun | null,
  threads: readonly ThreadView[],
  retriedAt: ReadonlyMap<string, number>,
): number | undefined {
  return limited(run, threads)
    .flatMap((l) => due(l, retriedAt) ?? [])
    .sort((a, b) => a - b)[0];
}
function due(l: { path: string[]; resets: string | null }, retriedAt: ReadonlyMap<string, number>) {
  const at = l.resets ? Date.parse(l.resets) : NaN;
  return !Number.isNaN(at) && at > (retriedAt.get(key(l.path)) ?? 0) ? at : null;
}
/** At a reset: each step past its own runs again, and is marked retried. */
export function retryDue(
  run: TaskRun | null,
  threads: readonly ThreadView[],
  retriedAt: Map<string, number>,
  now: number,
): TaskRun | null {
  let after = run;
  for (const l of limited(run, threads)) {
    const at = due(l, retriedAt);
    if (!after || at === null || at > now) continue;
    retriedAt.set(key(l.path), at);
    after = retryStep(after, l.path);
  }
  return after;
}

/**
 * The plan as kept on this device (38.8): with each step's section ID, read now, else the
 * one it was kept with.
 */
export function keep(
  run: TaskRun,
  ids: ReadonlyMap<string, string> | null,
  keptIds: Readonly<Record<string, string>>,
): { json: string; ids: Record<string, string> } {
  const kept: Record<string, string> = {};
  for (const p of pathsOf(run)) {
    const id = ids?.get(key(p)) ?? keptIds[key(p)];
    if (id) kept[key(p)] = id;
  }
  return { json: JSON.stringify({ run, ids: kept }), ids: kept };
}

/** A kept plan, its steps placed by ID on the doc as it is now; null when it can't be read. */
export function restore(
  json: string,
  doc: string,
  ids: ReadonlyMap<string, string> | null,
): { run: TaskRun; ids: Record<string, string> } | null {
  let kept: { run: TaskRun; ids: Record<string, string> };
  try {
    kept = JSON.parse(json) as { run: TaskRun; ids: Record<string, string> };
  } catch {
    return null;
  }
  const byId = new Map([...(ids ?? new Map<string, string>())].map(([p, id]) => [id, p]));
  return {
    run: remap({ ...kept.run, doc }, (p) => {
      const at = byId.get(kept.ids[key(p)] ?? "");
      return at ? at.split("\u0000") : null;
    }),
    ids: kept.ids,
  };
}

/** A step renamed or moved while it runs, found again by its ID; the same plan when none. */
export function relocate(
  run: TaskRun,
  tree: SectionTree,
  ids: ReadonlyMap<string, string>,
  keptIds: Readonly<Record<string, string>>,
): TaskRun {
  const here = new Set(tree.sections.map((s) => key(s.path)));
  const byId = new Map([...ids].map(([p, id]) => [id, p]));
  const moved = remap(run, (p) => {
    const at = byId.get(keptIds[key(p)] ?? "");
    return at && !here.has(key(p)) ? at.split("\u0000") : null;
  });
  return JSON.stringify(moved) === JSON.stringify(run) ? run : moved;
}

/** Steps whose heading is gone from the map but whose ID was kept: worth an ID read. */
export function lostSteps(
  run: TaskRun,
  tree: SectionTree,
  keptIds: Readonly<Record<string, string>>,
) {
  const here = new Set(tree.sections.map((s) => key(s.path)));
  return pathsOf(run).filter((p) => !here.has(key(p)) && keptIds[key(p)]);
}

/** The window's plans with this one in place: a new plan drops the doc's ended ones. */
export function withPlan(list: readonly TaskRun[], run: TaskRun): TaskRun[] {
  const known = list.some((p) => p.id === run.id);
  return known
    ? list.map((p) => (p.id === run.id ? run : p))
    : [...list.filter((p) => !(p.ended && p.doc === run.doc)), run];
}

/**
 * The plan a chat belongs to: the one whose tab it is, else the running plan one of whose
 * steps it ran, the latest first, else an ended one, for its finished checklist.
 */
export function chatPlan(
  list: readonly TaskRun[],
  on: Pick<ThreadView, "id" | "purpose" | "path">,
  tabs: ReadonlyMap<string, string | null>,
): TaskRun | null {
  const byTab = list.find((p) => !!p.id && tabs.get(p.id) === on.id);
  if (byTab) return byTab;
  const path = on.path;
  if (on.purpose !== "build" || !path) return null;
  const ran = [...list].reverse().filter((p) => (p.all ?? []).some((x) => samePath(x, path)));
  return ran.find((p) => !p.ended) ?? ran[0] ?? null;
}

/**
 * The plan a control acts on (Retry, Skip, I did it, Go): the one whose step it names, else the
 * plan in front if a step of its waits, else the one plan with such a step.
 */
export function controlPlan(
  list: readonly TaskRun[],
  kind: "retry" | "skip" | "done" | "go",
  path: readonly string[] | null | undefined,
  front: TaskRun | null,
): TaskRun | null {
  const asking = kind === "go" ? true : kind === "skip" ? undefined : false;
  if (path)
    return (
      list.find((p) => waitingAt(p, path, asking)) ?? list.find((p) => waitingAt(p, path)) ?? null
    );
  if (front && waitingAt(front, null, asking)) return front;
  const waiting = list.filter((p) => waitingAt(p, null, asking));
  return waiting.length === 1 ? (waiting[0] ?? null) : null;
}

/**
 * Tasks asked for right after another Execute, as an agent does for "all of these" (voice and
 * the map's tools): they run after it. In the plan that holds the one before, else a plan of
 * their own that waits on that one's run. Steps another plan holds are left out.
 */
export function executeAfter(
  list: readonly TaskRun[],
  steps: readonly Step[],
  o: { id: string; doc: string; before: { path: string[]; since: string } | null },
): TaskRun | null {
  const mine = going(list, o.doc);
  const fresh = steps.filter((s) => !holding(mine, s.path, o.doc));
  if (!fresh.length) return null;
  const all = fresh.map((s) => s.path);
  const host = o.before ? holding(mine, o.before.path, o.doc) : null;
  if (host) return { ...host, left: [...host.left, ...fresh], all: [...(host.all ?? []), ...all] };
  return o.before
    ? {
        id: o.id,
        left: [...fresh],
        current: { path: o.before.path, since: o.before.since },
        all: [o.before.path, ...all],
        doc: o.doc,
      }
    : { id: o.id, left: [...fresh], current: null, all, doc: o.doc };
}

/**
 * Execute on a box above running plans (mock frame 4): one plan of them, each a lane as it
 * stands (running, waiting on the person or for a run), steps done counted; the box's other
 * tasks after them, in reading order, none twice. A plan stopped before it starts on a tool,
 * or running a Together box of its own, isn't taken in yet: said so.
 */
function takeIn(
  list: readonly TaskRun[],
  under: readonly TaskRun[],
  o: {
    id: string;
    doc: string;
    text: string;
    tree: SectionTree;
    box: string[];
    tools: readonly ToolState[];
  },
): {
  plans: TaskRun[];
  says: Said;
  focus: string | null;
  changed: boolean;
  took?: string[];
} {
  const blocked = under.find(
    (p) => !!p.check?.length || !!p.together || p.left.some((s) => s.lane),
  );
  if (blocked)
    return {
      plans: [...list],
      says: [
        `“${blocked.box?.at(-1) ?? "A plan"}” under “${o.box.at(-1) ?? ""}” can't be taken in yet: ${blocked.check?.length ? "it waits to start on a tool" : "it has a Together box of its own"}.`,
      ],
      focus: blocked.id ?? null,
      changed: false,
    };
  const others = going(list, o.doc).filter((p) => !under.includes(p));
  const rest: Step[] = next
    .plan(o.text, o.tree, o.box)
    .filter((s) => !holding(under, s.path, o.doc) && !holding(others, s.path, o.doc))
    .map((s) => ({
      path: s.path,
      waits: s.waits,
      ask: s.ask,
      ...(s.lane ? { lane: s.lane } : {}),
    }));
  // Its other tasks need their tools as Execute does (38.26): with one that can't start, not yet.
  const problem = toolProblems(rest, o.tools)[0];
  if (problem)
    return {
      plans: [...list],
      says: [
        `“${o.box.at(-1) ?? ""}” waits to start: ${problem.tool} ${problem.why === "sign-in" ? "needs sign-in" : "isn't working"}.`,
      ],
      focus: under[0]?.id ?? null,
      changed: false,
    };
  const lanes = under.map((p) => ({
    left: p.left,
    current: p.current,
    // An Ask me step stopped at is `asking` alone in a lane: Go clears it, and a lane `held` too would never start again.
    ...(p.asking ? { asking: true } : p.held ? { held: true } : {}),
  }));
  const queued = under.flatMap((p) => (p.queued ? [p.queued] : [])).sort()[0];
  const run: TaskRun = {
    id: o.id,
    left: rest,
    current: null,
    box: o.box,
    all: [...under.flatMap((p) => p.all ?? []), ...rest.map((s) => s.path)],
    doc: o.doc,
    together: lanes,
    done: under.flatMap((p) => p.done ?? []),
    ...(queued ? { queued } : {}),
    ...(under.some((p) => p.private) ? { private: true } : {}),
  };
  return {
    plans: [...list.filter((p) => !under.includes(p) && !(p.ended && p.doc === o.doc)), run],
    says: [],
    focus: o.id,
    changed: true,
    took: under.flatMap((p) => (p.id ? [p.id] : [])),
  };
}
