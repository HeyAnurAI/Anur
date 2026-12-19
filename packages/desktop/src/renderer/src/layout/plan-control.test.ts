import { buildSectionTree } from "@anur/core";
import { describe, expect, it } from "vitest";
import type { ThreadView } from "../../../shared/ipc-contract.ts";
import {
  adoptAdded,
  chatPlan,
  controlPlan,
  executeAfter,
  executeBox,
  keep,
  lostSteps,
  nextReset,
  passed,
  relocate,
  restore,
  retried,
  retryDue,
  runFromHere,
  tick,
  whyHeld,
  withPlan,
} from "./plan-control.ts";
import { planLines, stuck, type TaskRun } from "./task-run.ts";

const DOC = `# Plan

## Launch

### Write the tagline ◌

Write Tagline.md.

### Write the announcement ◌

Write Announcement.md.

### Write the thank-you ◌

Write Thanks.md.

## Ship ⇉

### iOS

#### Build iOS ◌

### Web

#### Build web ◌
`;
const tree = buildSectionTree(DOC, { fileName: "Plan.md" });
const doc = "Plan.md";
const tagline = ["Plan", "Launch", "Write the tagline"];
const announce = ["Plan", "Launch", "Write the announcement"];
const thanks = ["Plan", "Launch", "Write the thank-you"];
const T0 = "2026-12-19T10:00:00.000Z";

/** A step's run as the window lists it. */
const chat = (
  path: string[],
  action: { state: string; outcome?: unknown; limit?: { resets: string | null } } | null,
  extra: Partial<ThreadView> = {},
) =>
  ({
    id: `t-${path.join("/")}`,
    purpose: "build",
    path,
    startedAt: "2026-12-19T10:00:01.000Z",
    busy: action?.state === "running",
    action: action && { detail: "", ask: null, ...action },
    items: [],
    ...extra,
  }) as unknown as ThreadView;

const execute = (
  list: readonly TaskRun[],
  box: string[],
  o: {
    id?: string;
    tools?: { name: string; state: "ready" | "sign-in" | "failed" | "starting" }[];
  } = {},
) => executeBox(list, { id: o.id ?? "p1", doc, text: DOC, tree, box, tools: o.tools ?? [] });
const launch = () => {
  const r = execute([], ["Plan", "Launch"]);
  return { ...r, run: r.plans.at(-1) ?? null };
};

describe("Execute on a box (38.7), several plans at once (Design - Several Plans)", () => {
  it("makes a plan of its tasks, in reading order, with its own ID", () => {
    const r = launch();
    expect(r).toMatchObject({ changed: true, focus: "p1" });
    expect(r.run?.left.map((s) => s.path)).toEqual([tagline, announce, thanks]);
    expect(r.run).toMatchObject({ id: "p1", box: ["Plan", "Launch"], doc, current: null });
  });

  it("starts a second plan beside the first, both kept", () => {
    const first = launch().plans;
    const r = execute(first, ["Plan", "Ship"], { id: "p2" });
    expect(r.plans.map((p) => p.id)).toEqual(["p1", "p2"]);
    expect(r.plans[1]?.left.map((x) => x.path.at(-1))).toEqual(["Build iOS", "Build web"]);
  });

  it("starts nothing on a box whose tasks run already, and brings that plan forward", () => {
    const first = launch().plans;
    const r = execute(first, ["Plan", "Launch"], { id: "p2" });
    expect(r).toMatchObject({ changed: false, focus: "p1" });
    expect(r.says[0]).toMatch(/^Nothing left to run under “Launch”/);
  });

  it("on a box above a plan going, takes that plan in, its other tasks after it", () => {
    const first = launch().plans;
    const r = execute(first, ["Plan"], { id: "p2" });
    expect(r).toMatchObject({ changed: true, focus: "p2", took: ["p1"] });
    expect(r.plans[0]?.together?.[0]?.left.map((x) => x.path.at(-1))).toEqual([
      "Write the tagline",
      "Write the announcement",
      "Write the thank-you",
    ]);
    expect(r.plans[0]?.left.map((x) => x.path.at(-1))).toEqual(["Build iOS", "Build web"]);
  });

  it("drops the doc's ended plans when a new one starts", () => {
    const ended: TaskRun = { id: "old", left: [], current: null, ended: true, doc };
    const elsewhere: TaskRun = { id: "far", left: [], current: null, ended: true, doc: "Other.md" };
    const r = execute([ended, elsewhere], ["Plan", "Launch"]);
    expect(r.plans.map((p) => p.id)).toEqual(["far", "p1"]);
  });

  it("stops before it starts on a tool that needs sign-in (38.26)", () => {
    const text = DOC.replace("Write the tagline", "Triage the Sentry errors");
    const t2 = buildSectionTree(text, { fileName: "Plan.md" });
    const r = executeBox([], {
      id: "p1",
      doc,
      text,
      tree: t2,
      box: ["Plan", "Launch"],
      tools: [{ name: "Sentry", state: "sign-in" }],
    });
    expect(r.plans[0]?.check?.[0]).toMatchObject({ tool: "Sentry", why: "sign-in" });
    expect(r.says[0]).toBe("“Launch” waits to start: Sentry needs sign-in.");
  });
});

describe("A plan's next move (38.7)", () => {
  const at = { doc, tree, text: () => DOC, threads: [] as ThreadView[], now: T0, cap: 3 };

  it("starts the first step of a new plan, a fresh one", () => {
    const t = tick(launch().run, at);
    expect(t.fresh).toBe(true);
    expect(t.start?.at.path).toEqual(tagline);
    expect(t.start?.at.index).toBe(
      tree.sections.findIndex((s) => s.path.join() === tagline.join()),
    );
  });

  it("starts a Together box's lanes at once, each with its box (38.19)", () => {
    const ship = execute([], ["Plan", "Ship"]).plans[0] ?? null;
    const t = tick(ship, at);
    expect(t.starts.map((s) => s.at.path.at(-1))).toEqual(["Build iOS", "Build web"]);
  });

  it("ends a plan whose next box is gone from the map", () => {
    const run: TaskRun = { left: [{ path: ["Plan", "Launch", "Gone"] }], current: null, doc };
    expect(tick(run, at)).toMatchObject({ changed: true, run: null, start: null });
  });

  it("leaves another doc's plan alone", () => {
    const run = { ...launch().run, doc: "Other.md" } as TaskRun;
    expect(tick(run, at)).toMatchObject({ changed: false, run });
  });
});

describe("A plan's next move, more cases", () => {
  const at = { doc, tree, text: () => DOC, threads: [] as ThreadView[], now: T0, cap: 3 };

  it("skips a task marked ❌ while the plan runs, and says so; the one running goes on", () => {
    const running: TaskRun = {
      left: [{ path: announce }, { path: thanks }],
      current: { path: tagline, since: T0 },
      all: [tagline, announce, thanks],
      doc,
      box: ["Plan", "Launch"],
    };
    const text = DOC.replace("### Write the announcement ◌", "### Write the announcement ❌");
    const marked = buildSectionTree(text, { fileName: "Plan.md" });
    const t = tick(running, { ...at, tree: marked, text: () => text });
    expect(t.changed).toBe(true);
    expect(t.run?.left).toEqual([{ path: thanks }]);
    expect(t.run?.current).toEqual(running.current);
    expect(t.says).toEqual([
      "“Write the announcement” is cancelled, so the plan goes on without it.",
    ]);
    // Said once: nothing left to cut on the next move.
    expect(tick(t.run, { ...at, tree: marked, text: () => text }).says).toEqual([]);
  });

  it("skips a lane's tasks under a box marked ❌ while the plan runs", () => {
    const ship: TaskRun = {
      left: [],
      current: null,
      together: [
        { left: [], current: { path: ["Plan", "Ship", "iOS", "Build iOS"], since: T0 } },
        { left: [{ path: ["Plan", "Ship", "Web", "Build web"] }], current: null },
      ],
      all: [
        ["Plan", "Ship", "iOS", "Build iOS"],
        ["Plan", "Ship", "Web", "Build web"],
      ],
      doc,
      box: ["Plan", "Ship"],
    };
    const text = DOC.replace("### Web\n", "### Web ❌\n");
    const marked = buildSectionTree(text, { fileName: "Plan.md" });
    const t = tick(ship, { ...at, tree: marked, text: () => text });
    expect(t.run?.together?.[1]?.left).toEqual([]);
    expect(t.says[0]).toMatch(/“Build web” is cancelled/);
    // Its line reads skipped, so the plan can still say done.
    const line = planLines(t.run as TaskRun, marked.sections, []).find(
      (l) => l.path.at(-1) === "Build web",
    );
    expect(line?.state).toBe("skipped");
  });

  it("leaves a plan alone when the ❌ is above the box Execute was pressed on", () => {
    const text = DOC.replace("## Launch\n", "## Launch ❌\n");
    const marked = buildSectionTree(text, { fileName: "Plan.md" });
    const lone: TaskRun = { left: [{ path: tagline }], current: null, box: tagline, doc };
    const t = tick(lone, { ...at, tree: marked, text: () => text });
    expect(t.says).toEqual([]);
    expect(t.start?.at.path).toEqual(tagline);
  });

  it("drops a ❌ task's tool check too, so the plan isn't held on it", () => {
    const held: TaskRun = {
      left: [{ path: announce }, { path: thanks }],
      current: null,
      check: [{ path: announce, tool: "Figma", why: "sign-in", connect: null }],
      doc,
      box: ["Plan", "Launch"],
    };
    const text = DOC.replace("### Write the announcement ◌", "### Write the announcement ❌");
    const marked = buildSectionTree(text, { fileName: "Plan.md" });
    const t = tick(held, { ...at, tree: marked, text: () => text });
    expect(t.run?.check ?? null).toBeNull();
    expect(tick(t.run, { ...at, tree: marked, text: () => text }).start?.at.path).toEqual(thanks);
  });

  it("is no longer fresh once a step has started", () => {
    const first = tick(launch().run, at);
    expect(tick(first.run, at).fresh).toBe(false);
  });

  it("runs the tasks a step added under its own box next, before the rest (38.20)", () => {
    const text = DOC.replace(
      "Write Tagline.md.",
      "Write Tagline.md.\n\n#### Short tagline ◌\n\n#### Long tagline ◌",
    );
    const grown = buildSectionTree(text, { fileName: "Plan.md" });
    const running: TaskRun = {
      left: [{ path: announce }, { path: thanks }],
      current: { path: tagline, since: T0 },
      all: [tagline, announce, thanks],
      doc,
      box: ["Plan", "Launch"],
    };
    const t = tick(running, { ...at, tree: grown, text: () => text });
    expect(t).toMatchObject({ changed: true, start: null });
    expect(t.run?.left.map((x) => x.path.at(-1))).toEqual([
      "Short tagline",
      "Long tagline",
      "Write the announcement",
      "Write the thank-you",
    ]);
  });

  it("holds a lane whose box is gone and starts the other (38.19)", () => {
    const ship = execute([], ["Plan", "Ship"]).plans[0] ?? null;
    const renamed = buildSectionTree(DOC.replace("Build web", "Deploy web"), {
      fileName: "Plan.md",
    });
    const t = tick(ship, { ...at, tree: renamed });
    expect(t.starts.map((x) => x.at.path.at(-1))).toEqual(["Build iOS"]);
    expect(t.run?.together?.some((l) => l.held)).toBe(true);
  });
});

describe("A lone Execute's added tasks run as a plan (38.20)", () => {
  const text = `# Plan\n\n## Cities ◌\n\nOne task per city.\n\n### Write Pune ◌\n\n### Write Lima ◌\n`;
  const t3 = buildSectionTree(text, { fileName: "Plan.md" });
  const o = { id: "p9", doc, text, tree: t3 };
  const proposing = [
    { kind: "options", box: null, options: [{ task: true }] },
  ] as unknown as ThreadView["items"];
  const ended = (proposed: boolean) =>
    chat(
      ["Plan", "Cities"],
      { state: "done", outcome: { kind: "done", note: "" } },
      { items: proposed ? proposing : [] },
    );

  it("runs the tasks it proposed under its box, as a plan of its own", () => {
    const run = adoptAdded([], ended(true), o);
    expect(run).toMatchObject({ id: "p9", box: ["Plan", "Cities"] });
    expect(run?.left.map((s) => s.path.at(-1))).toEqual(["Write Pune", "Write Lima"]);
  });

  it("runs nothing when its chat proposed no task, failed, or was a plan's own step", () => {
    expect(adoptAdded([], ended(false), o)).toBeNull();
    const failed = chat(["Plan", "Cities"], { state: "failed" }, { items: proposing });
    expect(adoptAdded([], failed, o)).toBeNull();
    const own: TaskRun = { id: "p1", left: [], current: null, all: [["Plan", "Cities"]], doc };
    expect(adoptAdded([own], ended(true), o)).toBeNull();
  });
});

describe("Run from here (38.10)", () => {
  it("replaces the plan that holds the step, stopping what runs in it", () => {
    const going: TaskRun = {
      id: "p1",
      left: [{ path: thanks }],
      current: { path: tagline, since: T0 },
      doc,
      box: ["Plan", "Launch"],
      all: [tagline, announce, thanks],
    };
    const busy = chat(tagline, { state: "running" });
    const r = runFromHere([going], announce, {
      id: "new",
      doc,
      text: DOC,
      tree,
      busy: (p) => (p.join() === tagline.join() ? busy : undefined),
    });
    expect(r?.stop).toEqual([busy.id]);
    expect(r?.run.id).toBe("p1");
    expect(r?.run.left.map((s) => s.path)).toEqual([announce, thanks]);
  });

  it("starts a plan of its own for a step in no plan, under the title's box", () => {
    const other: TaskRun = { id: "far", left: [{ path: ["X"] }], current: null, doc: "Other.md" };
    const r = runFromHere([other], thanks, {
      id: "new",
      doc,
      text: DOC,
      tree,
      busy: () => undefined,
    });
    expect(r?.run).toMatchObject({ id: "new", box: ["Plan", "Launch"], left: [{ path: thanks }] });
  });

  it("runs nothing for a step not on the map", () => {
    const o = { id: "new", doc, text: DOC, tree, busy: () => undefined };
    expect(runFromHere([], ["Plan", "Gone"], o)).toBeNull();
    expect(runFromHere([], ["Plan"], o)).toBeNull();
  });
});

describe("A waiting step's controls (38.11)", () => {
  const held: TaskRun = {
    left: [{ path: thanks }],
    current: { path: tagline, since: T0 },
    held: true,
    doc,
    box: ["Plan", "Launch"],
  };
  const o = { doc, busy: () => false };

  it("says why a control can't act now", () => {
    expect(whyHeld(null, null, o)).toBe("No step is waiting.");
    expect(whyHeld(held, null, { doc: "Other.md", busy: () => false })).toBe(
      "Open Plan.md to answer its waiting step.",
    );
    expect(whyHeld(held, null, { doc, busy: () => true })).toBe(
      "Its chat is working; wait for it to finish.",
    );
    expect(whyHeld(held, null, o)).toBeNull();
  });

  it("Skip marks the step cancelled with its line, and the plan goes on", () => {
    const r = passed(held, "skipped", "Not needed", null, new Date(T0));
    expect(r).toMatchObject({ section: tagline, status: "cancelled" });
    expect(r?.result).toMatch(/Not needed/);
    expect(r?.run.held).toBeFalsy();
  });

  it("I did it marks the step done", () => {
    expect(passed(held, "done", "Sent it myself", null, new Date(T0))).toMatchObject({
      section: tagline,
      status: "done",
    });
  });

  it("Retry runs the held step again", () => {
    expect(retried(held, null)?.held).toBeFalsy();
    expect(retried(held, null)?.left[0]).toEqual({ path: tagline });
  });
});

describe("A usage limit's reset (38.25)", () => {
  const resets = "2026-12-19T11:00:00.000Z";
  const held: TaskRun = { left: [], current: { path: tagline, since: T0 }, held: true, doc };
  const hit = chat(tagline, { state: "failed", limit: { resets } });

  it("runs the step again at its reset, once", () => {
    const retriedAt = new Map<string, number>();
    expect(nextReset(held, [hit], retriedAt)).toBe(Date.parse(resets));
    expect(retryDue(held, [hit], retriedAt, Date.parse(resets) - 1)).toBe(held);
    const after = retryDue(held, [hit], retriedAt, Date.parse(resets) + 1);
    expect(after?.held).toBeFalsy();
    // Limited again with the same reset: it waits for Retry, never loops.
    expect(nextReset(held, [hit], retriedAt)).toBeUndefined();
  });

  it("waits for Retry when the limit gives no reset time", () => {
    expect(
      nextReset(held, [chat(tagline, { state: "failed", limit: { resets: null } })], new Map()),
    ).toBeUndefined();
  });
});

describe("A plan kept through a restart and a rename (38.8)", () => {
  it("comes back with its steps found by ID, under a new name", () => {
    const run = launch().run as TaskRun;
    const ids = new Map(tree.sections.map((s, i) => [s.path.join("\u0000"), `id${String(i)}`]));
    const kept = keep(run, ids, {});
    const renamed = buildSectionTree(DOC.replace("Write the thank-you", "Thank the testers"), {
      fileName: "Plan.md",
    });
    const now = new Map(renamed.sections.map((s, i) => [s.path.join("\u0000"), `id${String(i)}`]));
    const back = restore(kept.json, doc, now);
    expect(back?.run.left.at(-1)?.path).toEqual(["Plan", "Launch", "Thank the testers"]);
    expect(restore("not json", doc, now)).toBeNull();
  });

  it("runs a step a plan kept before Ask me was removed was stopped at, a lane's too", () => {
    const ids = new Map(tree.sections.map((s, i) => [s.path.join("\u0000"), `id${String(i)}`]));
    const keptIds = Object.fromEntries([...ids].map(([p, id]) => [p, id]));
    const old = (run: object) => JSON.stringify({ run, ids: keptIds });
    const one = restore(
      old({
        left: [{ path: thanks }],
        current: { path: announce, since: T0 },
        held: true,
        asking: true,
      }),
      doc,
      ids,
    )?.run;
    expect(one).toMatchObject({ current: null, held: false });
    expect(one?.left.map((l) => l.path)).toEqual([announce, thanks]);
    expect(stuck(one ?? null)).toEqual([]);
    expect(
      tick(one ?? null, { doc, tree, text: () => DOC, threads: [], now: T0, cap: 3 }).start?.at
        .path,
    ).toEqual(announce);
    const lanes = restore(
      old({
        left: [],
        current: null,
        together: [
          { left: [], current: { path: announce, since: T0 }, asking: true },
          { left: [], current: { path: thanks, since: T0 }, held: true },
        ],
      }),
      doc,
      ids,
    )?.run;
    expect(lanes?.together?.[0]).toEqual({
      left: [{ path: announce }],
      current: null,
      held: false,
    });
    expect(lanes?.together?.[1]).toMatchObject({ held: true, current: { path: thanks } });
  });

  it("finds a step renamed while the plan runs", () => {
    const run = launch().run as TaskRun;
    const ids = new Map(tree.sections.map((s, i) => [s.path.join("\u0000"), `id${String(i)}`]));
    const kept = keep(run, ids, {}).ids;
    const renamed = buildSectionTree(DOC.replace("Write the thank-you", "Thank the testers"), {
      fileName: "Plan.md",
    });
    expect(new Set(lostSteps(run, renamed, kept).map((p) => p.join("/")))).toEqual(
      new Set([thanks.join("/")]),
    );
    const now = new Map(renamed.sections.map((s, i) => [s.path.join("\u0000"), `id${String(i)}`]));
    expect(relocate(run, renamed, now, kept).left.at(-1)?.path).toEqual([
      "Plan",
      "Launch",
      "Thank the testers",
    ]);
    expect(relocate(run, tree, ids, kept)).toBe(run);
  });
});

describe("Several plans: which plan, and steps never twice (Design - Several Plans)", () => {
  const p1: TaskRun = {
    id: "p1",
    left: [],
    current: { path: tagline, since: T0 },
    all: [tagline, announce],
    doc,
    box: ["Plan", "Launch"],
  };
  const ended: TaskRun = { id: "p0", left: [], current: null, all: [tagline], ended: true, doc };

  it("finds a chat's plan by its tab first, then a running plan over an ended one", () => {
    const step = { id: "c1", purpose: "build" as const, path: tagline };
    expect(chatPlan([ended, p1], step, new Map())?.id).toBe("p1");
    expect(chatPlan([ended, p1], step, new Map([["p0", "c1"]]))?.id).toBe("p0");
    expect(chatPlan([p1], { id: "x", purpose: null, path: tagline }, new Map())).toBeNull();
  });

  it("acts on the plan whose step waits, not the one in front that doesn't", () => {
    const waits: TaskRun = {
      id: "p2",
      left: [],
      current: { path: thanks, since: T0 },
      held: true,
      doc,
    };
    expect(controlPlan([p1, waits], null, p1)?.id).toBe("p2");
    expect(controlPlan([p1, waits], null, waits)?.id).toBe("p2");
    expect(controlPlan([p1, { ...waits, id: "p3" }, waits], null, p1)).toBeNull();
  });

  it("Run from here leaves out a step another plan holds", () => {
    const other: TaskRun = {
      id: "p2",
      left: [{ path: thanks }],
      current: null,
      all: [thanks],
      doc,
      box: ["Plan", "Launch"],
    };
    const r = runFromHere([other], announce, {
      id: "new",
      doc,
      text: DOC,
      tree,
      busy: () => undefined,
    });
    expect(r?.run.left.map((s) => s.path)).toEqual([announce]);
  });

  it("says a plan waits on the person, not that its tasks run, on Execute again", () => {
    const held: TaskRun = {
      ...p1,
      held: true,
      left: [{ path: announce }, { path: thanks }],
      all: [tagline, announce, thanks],
    };
    const r = execute([held], ["Plan", "Launch"], { id: "p2" });
    expect(r).toMatchObject({ changed: false, focus: "p1" });
    expect(r.says).toEqual(["“Launch” waits on you: answer it in its plan's tab."]);
  });

  it("a new plan drops the doc's ended ones; a known one is replaced in place", () => {
    expect(withPlan([ended, p1], { ...p1, id: "p9" }).map((p) => p.id)).toEqual(["p1", "p9"]);
    expect(withPlan([ended, p1], { ...p1, held: true }).map((p) => p.held)).toEqual([
      undefined,
      true,
    ]);
  });

  it("tasks asked for right after another join the plan running it", () => {
    const launchPlan = { ...p1, box: ["Plan", "Launch"] };
    const ship = [{ path: ["Plan", "Ship", "iOS", "Build iOS"] }];
    const joined = executeAfter([launchPlan], ship, {
      id: "n",
      doc,
      before: { path: ["Plan", "Launch"], since: T0 },
    });
    expect(joined).toMatchObject({ id: "p1" });
    expect(joined?.left.map((s) => s.path.at(-1))).toEqual(["Build iOS"]);
    const alone = executeAfter([], ship, { id: "n", doc, before: { path: tagline, since: T0 } });
    expect(alone).toMatchObject({ id: "n", current: { path: tagline } });
    expect(
      executeAfter([launchPlan], [{ path: tagline }], { id: "n", doc, before: null }),
    ).toBeNull();
  });
});

describe("Execute above running plans takes them in (mock frame 4)", () => {
  const Q1 = `# Q1

## Q1 launch

### Launch week

#### Write the draft ◌

#### Make the cover ◌

### Hire a designer

#### Write the job post ◌

#### Book calls ◌

### Update the pricing page ◌

Change the prices.
`;
  const q1 = buildSectionTree(Q1, { fileName: "Q1.md" });
  const at = (box: string[], id: string, list: TaskRun[] = []) =>
    executeBox(list, { id, doc: "Q1.md", text: Q1, tree: q1, box, tools: [] });
  const week = ["Q1", "Q1 launch", "Launch week"];
  const hire = ["Q1", "Q1 launch", "Hire a designer"];
  const draft = [...week, "Write the draft"];
  const post = [...hire, "Write the job post"];

  it("makes one plan of them, each a lane as it stands, the box's other tasks after", () => {
    const a = at(week, "a").plans;
    const b = at(hire, "b", a).plans;
    const running = b.map((p) =>
      p.id === "a" ? { ...p, current: { path: draft, since: T0 }, left: p.left.slice(1) } : p,
    );
    const r = at(["Q1", "Q1 launch"], "q", running);
    expect(r).toMatchObject({ changed: true, focus: "q", took: ["a", "b"] });
    expect(r.plans.map((p) => p.id)).toEqual(["q"]);
    const q = r.plans[0];
    expect(q?.together?.map((l) => l.current?.path ?? l.left[0]?.path)).toEqual([draft, post]);
    expect(q?.left.map((s) => s.path.at(-1))).toEqual(["Update the pricing page"]);
  });

  it("keeps a plan waiting on the person waiting, as its lane", () => {
    const a = at(week, "a").plans.map((p) => ({
      ...p,
      current: { path: draft, since: T0 },
      held: true,
      left: p.left.slice(1),
    }));
    const q = at(["Q1", "Q1 launch"], "q", a).plans[0];
    expect(q?.together?.[0]).toMatchObject({ held: true, current: { path: draft } });
  });

  it("waits on its lanes' runs, starting nothing twice, the rest after them", () => {
    const a = at(week, "a").plans.map((p) => ({
      ...p,
      current: { path: draft, since: T0 },
      left: p.left.slice(1),
    }));
    const q = at(["Q1", "Q1 launch"], "q", a).plans[0] ?? null;
    const busy = chat(draft, { state: "running" });
    const t = tick(q, { doc: "Q1.md", tree: q1, text: () => Q1, threads: [busy], now: T0, cap: 3 });
    // Its lane's run goes on: nothing starts twice, and the box's other tasks wait for it.
    expect(t.starts).toEqual([]);
    expect(t.start).toBeNull();
    expect(q?.left.map((x) => x.path.at(-1))).toEqual([
      "Write the job post",
      "Book calls",
      "Update the pricing page",
    ]);
  });

  it("keeps a taken-in plan's held step held, and Retry starts it in its lane", () => {
    const a = at(week, "a").plans.map((p) => ({
      ...p,
      current: { path: draft, since: T0 },
      left: p.left.slice(1),
      held: true,
    }));
    const q = at(["Q1", "Q1 launch"], "q", a).plans[0];
    expect(q?.together?.[0]).toMatchObject({ held: true });
    const again = q ? retried(q, draft) : null;
    const t = tick(again, { doc: "Q1.md", tree: q1, text: () => Q1, threads: [], now: T0, cap: 3 });
    expect(t.starts.map((x) => x.at.path.at(-1))).toEqual(["Write the draft"]);
  });

  it("won't take in a plan with a Together box still to run", () => {
    const a = at(week, "a").plans.map((p) => ({
      ...p,
      left: p.left.map((x, i) => (i === 0 ? { ...x, lane: { group: 0, lane: 0 } } : x)),
    }));
    const r = at(["Q1", "Q1 launch"], "q", a);
    expect(r).toMatchObject({ changed: false, focus: "a" });
    expect(r.says[0]).toMatch(/Together box of its own/);
  });

  it("won't take in a plan waiting to start on a tool", () => {
    const a = at(week, "a").plans.map((p) => ({
      ...p,
      check: [{ path: draft, tool: "Figma", why: "sign-in" as const, connect: null }],
    }));
    const r = at(["Q1", "Q1 launch"], "q", a);
    expect(r).toMatchObject({ changed: false, focus: "a" });
    expect(r.says[0]).toMatch(/can't be taken in yet: it waits to start on a tool/);
  });

  it("won't take them in while one of the box's other tasks can't start on its tool", () => {
    const text = Q1.replace(
      "### Update the pricing page ◌",
      "### Update the pricing page in Figma ◌",
    );
    const tree = buildSectionTree(text, { fileName: "Q1.md" });
    const a = executeBox([], { id: "a", doc: "Q1.md", text, tree, box: week, tools: [] }).plans;
    const r = executeBox(a, {
      id: "q",
      doc: "Q1.md",
      text,
      tree,
      box: ["Q1", "Q1 launch"],
      tools: [{ name: "figma", state: "sign-in" }],
    });
    expect(r).toMatchObject({ changed: false, focus: "a" });
    expect(r.says[0]).toMatch(/waits to start: .*needs sign-in/i);
  });
});
