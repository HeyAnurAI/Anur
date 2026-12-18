import { buildSectionTree } from "@anur/core";
import { describe, expect, it } from "vitest";
import type { ThreadView } from "../../../shared/ipc-contract.ts";
import {
  canExecute,
  fromHere,
  goStep,
  idle,
  passStep,
  planLines,
  planSummary,
  retryStep,
  stepTasks,
  type TaskRun,
} from "./task-run.ts";

const DOC = `# Plan

## Launch day

### Email Arjun the beta link ✅

### Invite the team to the demo ◌

### Post the note in Slack ◌

## Pricing
`;
const sections = buildSectionTree(DOC, { fileName: "Plan.md" }).sections;
const run = (path: string[], action: NonNullable<ThreadView["action"]>, busy = false) =>
  ({
    id: `t-${path.join("/")}`,
    purpose: "build",
    path,
    startedAt: "2026-12-04T10:00:00.000Z",
    busy,
    action,
  }) as unknown as ThreadView;
const invite = ["Plan", "Launch day", "Invite the team to the demo"];
const post = ["Plan", "Launch day", "Post the note in Slack"];

describe("Execute on a box with tasks under it (31.8)", () => {
  // A 🚧 left by a run that ended runs again; one whose run is going is waited on (38.7).
  it("waits on a task in progress only while its run is going", () => {
    const r: TaskRun = { left: [{ path: invite, waits: true }, { path: post }], current: null };
    const stale = stepTasks(r, [], "2026-12-04T10:00:00.000Z");
    expect(stale.start).toEqual(invite);
    const going = [
      {
        ...run(invite, { state: "running", detail: "", ask: null }, true),
        startedAt: "2026-12-04T09:58:00.000Z",
      },
    ];
    const held = stepTasks(r, going, "2026-12-04T10:00:00.000Z");
    expect(held.start).toBeNull();
    expect(held.run?.current).toEqual({ path: invite, since: "2026-12-04T09:58:00.000Z" });
  });

  it("starts the first, waits while it runs, then starts the next", () => {
    let r: TaskRun | null = { left: [{ path: invite }, { path: post }], current: null };
    const first = stepTasks(r, [], "2026-12-04T10:00:00.000Z");
    expect(first.start).toEqual(invite);
    r = first.run;
    if (!r) throw new Error("stopped");
    const busy = [run(invite, { state: "running", detail: "", ask: null }, true)];
    expect(stepTasks(r, busy, "2026-12-04T10:01:00.000Z").start).toBeNull();
    const done = [
      run(invite, {
        state: "done",
        detail: "",
        ask: null,
        outcome: { kind: "done", note: "", send: null },
      }),
    ];
    expect(stepTasks(r, done, "2026-12-04T10:02:00.000Z").start).toEqual(post);
  });

  // Task 2 couldn't see the link task 1 made (2026-12-05).
  it("hands the next task what the ones before it made", () => {
    const r: TaskRun = {
      left: [{ path: post }],
      current: { path: invite, since: "2026-12-04T10:00:00.000Z" },
    };
    const ended = [
      {
        ...run(invite, {
          state: "done",
          detail: "",
          ask: null,
          outcome: { kind: "done", note: "Filed WEB-12", send: null },
        }),
        lastReply: "Filed it: https://linear.app/x/issue/WEB-12",
      },
    ];
    const step = stepTasks(r, ended, "2026-12-04T10:02:00.000Z");
    expect(step.start).toEqual(post);
    expect(step.earlier).toEqual([
      {
        task: invite.at(-1),
        outcome: "done",
        note: "Filed WEB-12",
        reply: "Filed it: https://linear.app/x/issue/WEB-12",
      },
    ]);
    expect(step.run?.done).toEqual(step.earlier);
  });

  it("holds on a task that waits on the person or is blocked, so none runs past it (38.11)", () => {
    const r: TaskRun = {
      left: [{ path: post }],
      current: { path: invite, since: "2026-12-04T10:00:00.000Z" },
    };
    for (const kind of ["needs_you", "blocked"] as const) {
      const ended = [
        run(invite, {
          state: kind === "blocked" ? "failed" : "needs",
          detail: "",
          ask: null,
          outcome: { kind, note: "", send: null },
        }),
      ];
      expect(stepTasks(r, ended, "2026-12-04T10:02:00.000Z")).toMatchObject({
        run: { held: true, current: { path: invite } },
        start: null,
      });
    }
  });

  it("goes on from a held task once it's answered and done", () => {
    const r: TaskRun = {
      left: [{ path: post }],
      current: { path: invite, since: "2026-12-04T10:00:00.000Z" },
      held: true,
    };
    const answered = [
      run(invite, {
        state: "done",
        detail: "",
        ask: null,
        outcome: { kind: "done", note: "Sent", send: null },
      }),
    ];
    expect(stepTasks(r, answered, "2026-12-04T10:05:00.000Z").start).toEqual(post);
  });

  it("runs a held task again, or passes it with the person's note for the next", () => {
    const r: TaskRun = {
      left: [{ path: post }],
      current: { path: invite, since: "2026-12-04T10:00:00.000Z" },
      held: true,
    };
    expect(retryStep(r)).toMatchObject({
      left: [{ path: invite }, { path: post }],
      current: null,
      held: false,
    });
    const passed = passStep(r, "done", "https://linear.app/x/WEB-1");
    expect(passed).toMatchObject({ current: null, held: false });
    expect(passed.done?.at(-1)).toMatchObject({
      task: invite.at(-1),
      note: "https://linear.app/x/WEB-1",
    });
    expect(stepTasks(passed, [], "2026-12-04T10:06:00.000Z").earlier.at(-1)?.note).toBe(
      "https://linear.app/x/WEB-1",
    );
  });
});

describe("the plan's checklist (38.10)", () => {
  const doc =
    "# Plan\n\n## Launch ◌\n\n### Draft ✅\n\n### Assets\n\n#### Cover ◌\n\n#### Cut ❌\n\n### Email ◌\n";
  const s = buildSectionTree(doc, { fileName: "Plan.md" }).sections;
  const p = (...n: string[]) => ["Plan", "Launch", ...n];
  const r: TaskRun = {
    left: [{ path: p("Email") }],
    current: { path: p("Assets", "Cover"), since: "2026-12-04T10:00:00.000Z" },
    held: true,
    box: ["Plan", "Launch"],
    all: [p("Draft"), p("Assets", "Cover"), p("Assets", "Cut"), p("Email")],
  };
  const ended = [
    run(p("Assets", "Cover"), {
      state: "needs",
      detail: "",
      ask: null,
      outcome: { kind: "needs_you", note: "", send: null },
    }),
  ];

  it("lists every step, indented under its section, with how it stands", () => {
    expect(planLines(r, s, ended).map((l) => [l.path.at(-1), l.depth, l.state])).toEqual([
      ["Draft", 0, "done"],
      ["Assets", 0, "section"],
      ["Cover", 1, "needs"],
      ["Cut", 1, "skipped"],
      ["Email", 0, "todo"],
    ]);
  });

  it("folds to one line", () => {
    expect(planSummary("Launch", planLines(r, s, ended))).toBe("Launch · 2 of 4 · Cover needs you");
  });
});

describe("Only tasks run (38.30)", () => {
  const nested = buildSectionTree(
    "# Q1\n\n## Hire a designer\n\n### Sourcing\n\n#### Ask Sam for referrals ◌\n\n## Budget\n\nRemote, EU hours.\n",
    { fileName: "Q1.md" },
  ).sections;
  it("runs a task, and a box with a task anywhere under it", () => {
    expect(canExecute(sections, invite)).toBe(true);
    expect(canExecute(sections, ["Plan", "Launch day"])).toBe(true);
    expect(canExecute(nested, ["Q1", "Hire a designer"])).toBe(true);
    expect(canExecute(nested, ["Q1"])).toBe(true);
  });
  it("doesn't run a plain box with no task in it or under it", () => {
    expect(canExecute(sections, ["Plan", "Pricing"])).toBe(false);
    expect(canExecute(nested, ["Q1", "Budget"])).toBe(false);
  });
});

describe("a plan's held step and its end (38.11)", () => {
  const p = (...n: string[]) => ["Plan", "Launch", ...n];
  const r: TaskRun = {
    left: [{ path: p("Email") }],
    current: { path: p("Cover"), since: "2026-12-04T10:00:00.000Z" },
    box: ["Plan", "Launch"],
    all: [p("Cover"), p("Email")],
    doc: "Plan.md",
  };
  const ended = (state: "stopped" | "done", outcome: boolean) => [
    run(p("Cover"), {
      state,
      detail: "",
      ask: null,
      ...(outcome ? { outcome: { kind: "done" as const, note: "", send: null } } : {}),
    }),
  ];

  it("ends the plan when the person stops the step's run", () => {
    expect(stepTasks(r, ended("stopped", false), "2026-12-04T10:01:00.000Z").run).toBeNull();
  });

  it("keeps a held step held when its chat is gone, or a reply didn't report", () => {
    const held = { ...r, held: true };
    expect(stepTasks(held, [], "2026-12-04T10:01:00.000Z").run).toBe(held);
    expect(stepTasks(held, ended("done", false), "2026-12-04T10:01:00.000Z").run?.held).toBe(true);
    expect(stepTasks(held, ended("done", true), "2026-12-04T10:01:00.000Z").start).toEqual(
      p("Email"),
    );
  });

  it("stays, done, once the last step ends, with its box and steps", () => {
    const last: TaskRun = {
      ...r,
      left: [],
      current: { path: p("Email"), since: "2026-12-04T10:00:00.000Z" },
    };
    const done = [
      run(p("Email"), {
        state: "done",
        detail: "",
        ask: null,
        outcome: { kind: "done", note: "", send: null },
      }),
    ];
    expect(stepTasks(last, done, "2026-12-04T10:02:00.000Z").run).toMatchObject({
      ended: true,
      box: ["Plan", "Launch"],
      current: null,
    });
  });

  it("gives way to a new Execute when held, ended or on another doc", () => {
    expect(idle(r, "Plan.md")).toBe(false);
    expect(idle({ ...r, held: true }, "Plan.md")).toBe(true);
    expect(idle({ ...r, ended: true }, "Plan.md")).toBe(true);
    expect(idle(r, "Other.md")).toBe(true);
  });
});

describe("Run from here (38.10)", () => {
  const plan = [
    { index: 2, path: ["P", "Prep", "A"], waits: false },
    { index: 3, path: ["P", "Prep", "B"], waits: false },
    { index: 4, path: ["P", "Send"], waits: true },
  ];

  it("runs a title-only parent's tasks once each, not the parent too", () => {
    expect(
      fromHere(plan, { index: 1, path: ["P", "Prep"] }, true).map((s) => s.path.at(-1)),
    ).toEqual(["A", "B", "Send"]);
  });

  it("runs a task from its place on, keeping a step's wait", () => {
    expect(fromHere(plan, { index: 3, path: ["P", "Prep", "B"] }, false)).toEqual([
      { path: ["P", "Prep", "B"], waits: false, ask: false },
      { path: ["P", "Send"], waits: true, ask: false },
    ]);
  });

  it("runs a done task again, then the steps after it", () => {
    expect(
      fromHere(plan.slice(1), { index: 2, path: ["P", "Prep", "A"] }, false).map((s) =>
        s.path.at(-1),
      ),
    ).toEqual(["A", "B", "Send"]);
  });
});

describe("Ask me stops the plan before its task (38.22)", () => {
  const p = (...n: string[]) => ["Plan", "Launch", ...n];
  const r: TaskRun = {
    left: [{ path: p("Post"), ask: true }, { path: p("Email") }],
    current: null,
    box: ["Plan", "Launch"],
    all: [p("Post"), p("Email")],
    doc: "Plan.md",
  };

  it("stops before it, starting nothing, and stays stopped", () => {
    const at = stepTasks(r, [], "2026-12-04T10:00:00.000Z");
    expect(at.start).toBeNull();
    expect(at.run).toMatchObject({ asking: true, held: true, current: { path: p("Post") } });
    const still = at.run as TaskRun;
    expect(stepTasks(still, [], "2026-12-04T10:05:00.000Z").run).toBe(still);
    expect(planSummary("Launch", planLines(still, [], []))).toBe("Launch · 0 of 2 · Post asks you");
  });

  it("runs it on Go, with what the person said first", () => {
    const asked = stepTasks(r, [], "2026-12-04T10:00:00.000Z").run as TaskRun;
    const go = stepTasks(goStep(asked, "use the shorter text"), [], "2026-12-04T10:01:00.000Z");
    expect(go.start).toEqual(p("Post"));
    expect(go.note).toBe("use the shorter text");
    expect(go.run?.asking).toBe(false);
  });

  it("goes on to the next on Skip, and Retry doesn't run it", () => {
    const asked = stepTasks(r, [], "2026-12-04T10:00:00.000Z").run as TaskRun;
    expect(retryStep(asked)).toBe(asked);
    const skipped = passStep(asked, "skipped", "not this week");
    expect(skipped.asking).toBe(false);
    expect(stepTasks(skipped, [], "2026-12-04T10:01:00.000Z").start).toEqual(p("Email"));
  });

  it("follows a run the person started on it themselves, as their Go", () => {
    const asked = stepTasks(r, [], "2026-12-04T10:00:00.000Z").run as TaskRun;
    const theirs = [
      {
        ...run(p("Post"), { state: "running", detail: "", ask: null }, true),
        startedAt: "2026-12-04T10:02:00.000Z",
      },
    ];
    const step = stepTasks(asked, theirs, "2026-12-04T10:03:00.000Z");
    expect(step.start).toBeNull();
    expect(step.run).toMatchObject({ asking: false, held: false, current: { path: p("Post") } });
  });

  it("waits on a run of it going already, instead of asking", () => {
    const going = [run(p("Post"), { state: "running", detail: "", ask: null }, true)];
    const step = stepTasks(
      { ...r, left: [{ path: p("Post"), ask: true, waits: true }, { path: p("Email") }] },
      going,
      "2026-12-04T10:00:00.000Z",
    );
    expect(step.start).toBeNull();
    expect(step.run?.asking).toBeFalsy();
  });
});
