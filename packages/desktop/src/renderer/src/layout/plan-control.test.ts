import { buildSectionTree } from "@anur/core";
import { describe, expect, it } from "vitest";
import type { ThreadView } from "../../../shared/ipc-contract.ts";
import {
  adoptAdded,
  executeBox,
  goNow,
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
} from "./plan-control.ts";
import type { TaskRun } from "./task-run.ts";

const DOC = `# Plan

## Launch

### Write the tagline ◌

Write Tagline.md.

### Write the announcement ✋ ◌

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

const launch = () => executeBox(null, { doc, text: DOC, tree, box: ["Plan", "Launch"], tools: [] });

describe("Execute on a box (38.7)", () => {
  it("makes a plan of its tasks, in reading order, Ask me kept", () => {
    const r = launch();
    expect(r.changed).toBe(true);
    expect(r.run?.left.map((s) => s.path)).toEqual([tagline, announce, thanks]);
    expect(r.run?.left[1]?.ask).toBe(true);
    expect(r.run).toMatchObject({ box: ["Plan", "Launch"], doc, current: null });
  });

  it("adds to the plan going on this doc, and says nothing is left when all are queued", () => {
    const first = launch().run;
    const again = executeBox(first, { doc, text: DOC, tree, box: ["Plan", "Launch"], tools: [] });
    expect(again.changed).toBe(false);
    expect(again.says[0]).toMatch(/^Nothing left to run under “Launch”/);
  });

  it("replaces another doc's plan, which is then forgotten", () => {
    const other: TaskRun = {
      left: [],
      current: { path: ["X"], since: T0 },
      doc: "Other.md",
      held: true,
      box: ["X"],
    };
    const r = executeBox(other, { doc, text: DOC, tree, box: ["Plan", "Launch"], tools: [] });
    expect(r.forget).toBe("Other.md");
    expect(r.says[0]).toBe("Left “X” waiting on “X”.");
    expect(r.run?.doc).toBe(doc);
  });

  it("stops before it starts on a tool that needs sign-in (38.26)", () => {
    const text = DOC.replace("Write the tagline", "Triage the Sentry errors");
    const t2 = buildSectionTree(text, { fileName: "Plan.md" });
    const r = executeBox(null, {
      doc,
      text,
      tree: t2,
      box: ["Plan", "Launch"],
      tools: [{ name: "Sentry", state: "sign-in" }],
    });
    expect(r.run?.check?.[0]).toMatchObject({ tool: "Sentry", why: "sign-in" });
    expect(r.says[0]).toBe("“Launch” waits to start: Sentry needs sign-in.");
  });
});

describe("Execute on a box, more cases", () => {
  it("adds another box's tasks after the plan going, with no check before start", () => {
    const going = launch().run as TaskRun;
    const r = executeBox(going, {
      doc,
      text: DOC,
      tree,
      box: ["Plan", "Ship"],
      tools: [{ name: "Sentry", state: "sign-in" }],
    });
    expect(r.run?.left.map((x) => x.path.at(-1))).toEqual([
      "Write the tagline",
      "Write the announcement",
      "Write the thank-you",
      "Build iOS",
      "Build web",
    ]);
    expect(r.run).toMatchObject({ box: ["Plan", "Launch"], doc });
    expect(r.run?.check).toBeUndefined();
    expect(r.says).toEqual([]);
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

  it("stops before an Ask me step and says so, starting nothing", () => {
    const first = tick(launch().run, at);
    const done = chat(tagline, { state: "done", outcome: { kind: "done", note: "Wrote it" } });
    const t = tick(first.run, { ...at, threads: [done] });
    expect(t.start).toBeNull();
    expect(t.run).toMatchObject({ asking: true, current: { path: announce } });
    expect(t.says).toEqual(["“Write the announcement” asks you first: Go or Skip in its panel."]);
    // Asked already: said once, nothing more on the next move.
    expect(tick(t.run, { ...at, threads: [done] }).says).toEqual([]);
  });

  it("passes an Ask me step whose box is gone, and says so", () => {
    const asking: TaskRun = {
      left: [{ path: thanks }],
      current: { path: ["Plan", "Launch", "Gone"], since: T0 },
      held: true,
      asking: true,
      doc,
      box: ["Plan", "Launch"],
    };
    const t = tick(asking, at);
    expect(t.changed).toBe(true);
    expect(t.says[0]).toBe("“Gone” is gone from the map, so the plan went on without it.");
    expect(t.run?.asking).toBeFalsy();
  });

  it("starts a Together box's lanes at once, each with its box (38.19)", () => {
    const ship = executeBox(null, { doc, text: DOC, tree, box: ["Plan", "Ship"], tools: [] }).run;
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
      left: [{ path: announce, ask: true }, { path: thanks }],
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
    const ship = executeBox(null, { doc, text: DOC, tree, box: ["Plan", "Ship"], tools: [] }).run;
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
  const ended = (proposed: boolean) =>
    chat(
      ["Plan", "Cities"],
      { state: "done", outcome: { kind: "done", note: "" } },
      {
        items: proposed
          ? ([
              { kind: "options", box: null, options: [{ task: true }] },
            ] as unknown as ThreadView["items"])
          : [],
      },
    );

  it("runs the tasks it proposed under its box", () => {
    const run = adoptAdded(null, ended(true), { doc, text, tree: t3 });
    expect(run?.left.map((s) => s.path.at(-1))).toEqual(["Write Pune", "Write Lima"]);
    expect(run?.box).toEqual(["Plan", "Cities"]);
  });

  it("runs nothing when its chat proposed no task", () => {
    expect(adoptAdded(null, ended(false), { doc, text, tree: t3 })).toBeNull();
  });

  it("runs nothing for a chat that failed, or for a plan's own step", () => {
    const failed = chat(
      ["Plan", "Cities"],
      { state: "failed" },
      {
        items: [
          { kind: "options", box: null, options: [{ task: true }] },
        ] as unknown as ThreadView["items"],
      },
    );
    expect(adoptAdded(null, failed, { doc, text, tree: t3 })).toBeNull();
    const own: TaskRun = { left: [], current: null, all: [["Plan", "Cities"]], doc };
    expect(adoptAdded(own, ended(true), { doc, text, tree: t3 })).toBeNull();
  });

  it("adds them after the plan going on this doc", () => {
    const going: TaskRun = {
      left: [{ path: ["Plan", "Other"] }],
      current: { path: ["Plan", "Now"], since: T0 },
      all: [
        ["Plan", "Other"],
        ["Plan", "Now"],
      ],
      doc,
      box: ["Plan"],
    };
    const run = adoptAdded(going, ended(true), { doc, text, tree: t3 });
    expect(run?.left.map((x) => x.path.at(-1))).toEqual(["Other", "Write Pune", "Write Lima"]);
    expect(run?.box).toEqual(["Plan"]);
  });
});

describe("Run from here (38.10)", () => {
  it("runs the step and every one after it, stopping what runs now", () => {
    const going: TaskRun = {
      left: [{ path: thanks }],
      current: { path: tagline, since: T0 },
      doc,
      box: ["Plan", "Launch"],
      all: [tagline, announce, thanks],
    };
    const busy = chat(tagline, { state: "running" });
    const r = runFromHere(going, announce, {
      doc,
      text: DOC,
      tree,
      busy: (p) => (p.join() === tagline.join() ? busy : undefined),
    });
    expect(r?.stop).toEqual([busy.id]);
    expect(r?.run?.left.map((s) => s.path)).toEqual([announce, thanks]);
  });

  // As today: another doc's plan gives way (it counts as idle here), so its guard never says
  // "stop it there first". Several plans (Design - Several Plans, PR 2) lets both run.
  it("takes over from a plan on another doc, as today", () => {
    const other: TaskRun = {
      left: [{ path: ["X"] }],
      current: { path: ["Y"], since: T0 },
      doc: "Other.md",
    };
    const r = runFromHere(other, announce, { doc, text: DOC, tree, busy: () => undefined });
    expect(r?.run).toMatchObject({ doc, box: ["Plan", "Launch"] });
    expect(r?.says).toEqual([]);
  });

  it("runs a box outside the plan going as its own, and nothing for a path not on the map", () => {
    const r = runFromHere(null, thanks, { doc, text: DOC, tree, busy: () => undefined });
    expect(r?.run).toMatchObject({ box: ["Plan", "Launch"], left: [{ path: thanks }] });
    expect(
      runFromHere(null, ["Plan", "Gone"], { doc, text: DOC, tree, busy: () => undefined }),
    ).toBeNull();
    expect(runFromHere(null, ["Plan"], { doc, text: DOC, tree, busy: () => undefined })).toBeNull();
  });
});

describe("A waiting step's controls (38.11, 38.22)", () => {
  const held: TaskRun = {
    left: [{ path: thanks }],
    current: { path: tagline, since: T0 },
    held: true,
    doc,
    box: ["Plan", "Launch"],
  };
  const asking: TaskRun = { ...held, current: { path: announce, since: T0 }, asking: true };
  const o = { doc, busy: () => false };

  it("says why a control can't act now", () => {
    expect(whyHeld(null, "retry", null, o)).toBe("No step is waiting.");
    expect(whyHeld(held, "go", null, o)).toBe("No step is waiting for a Go.");
    expect(whyHeld(asking, "retry", null, o)).toBe("It hasn't run yet: say go, or skip it.");
    expect(whyHeld(held, "retry", null, { doc: "Other.md", busy: () => false })).toBe(
      "Open Plan.md to answer its waiting step.",
    );
    expect(whyHeld(held, "retry", null, { doc, busy: () => true })).toBe(
      "Its chat is working; wait for it to finish.",
    );
    expect(whyHeld(held, "retry", null, o)).toBeNull();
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

  it("Retry runs the held step again; Go starts the asking one", () => {
    expect(retried(held, null)?.held).toBeFalsy();
    expect(goNow(asking, "shorter", null)?.left[0]).toMatchObject({
      path: announce,
      go: true,
      note: "shorter",
    });
    expect(goNow(held, "", null)).toBeNull();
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
