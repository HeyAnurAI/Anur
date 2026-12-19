import { buildSectionTree } from "../../sections/tree.ts";
import { describe, expect, it } from "vitest";
import {
  addSteps,
  stuck,
  waitingAt,
  canExecute,
  fromHere,
  idle,
  limited,
  pathsOf,
  remap,
  recheck,
  requeue,
  queuedNext,
  skipChecked,
  passStep,
  planLines,
  planSummary,
  retryStep,
  stepTasks,
  type TaskRun,
  type RunView,
} from "./plan-run.ts";

const DOC = `# Plan

## Launch day

### Email Arjun the beta link ✅

### Invite the team to the demo ◌

### Post the note in Slack ◌

## Pricing
`;
const sections = buildSectionTree(DOC, { fileName: "Plan.md" }).sections;
const run = (path: string[], action: NonNullable<RunView["action"]>, busy = false) =>
  ({
    id: `t-${path.join("/")}`,
    purpose: "build",
    path,
    startedAt: "2026-12-04T10:00:00.000Z",
    busy,
    action,
  }) as unknown as RunView;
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
        path: invite,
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

describe("a step that ends partly done (2026-12-19)", () => {
  const T = "2026-12-04T10:00:00.000Z";
  const box = ["Trip", "Write a note per city"];
  const pune = [...box, "Write Pune note"];
  const pack = ["Trip", "Write the packing list"];
  const partial = run(box, {
    state: "needs",
    detail: "",
    ask: null,
    outcome: { kind: "partial", note: "Added a task per city.", send: null },
  });

  it("holds the plan, unless it added its tasks under its own box (For each), which go on", () => {
    const held = stepTasks(
      { left: [{ path: pack }], current: { path: box, since: T } },
      [partial],
      T,
    );
    expect(held.run).toMatchObject({ held: true });
    expect(held.start).toBeNull();
    const added = stepTasks(
      { left: [{ path: pune }, { path: pack }], current: { path: box, since: T } },
      [partial],
      T,
    );
    expect(added.start).toEqual(pune);
  });
});

describe("a step that found nothing to do (2026-12-19)", () => {
  const doc = "# Plan\n\n## Week\n\n### Reply to customers ◌\n\n### Write the brief ◌\n";
  const reply = ["Plan", "Week", "Reply to customers"];
  const brief = ["Plan", "Week", "Write the brief"];
  const T = "2026-12-04T10:00:00.000Z";
  const plan: TaskRun = {
    left: [{ path: reply }, { path: brief }],
    current: null,
    all: [reply, brief],
    box: ["Plan", "Week"],
  };

  it("counts as through, so the plan reads done though its box keeps ◌", () => {
    const a = stepTasks(plan, [], T).run as TaskRun;
    const none = run(reply, {
      state: "done",
      detail: "",
      ask: null,
      outcome: { kind: "nothing", note: "No customer emails.", send: null },
    });
    const b = stepTasks(a, [none], T).run as TaskRun;
    expect(b.done?.[0]).toMatchObject({ path: reply, outcome: "nothing" });
    const wrote = run(brief, {
      state: "done",
      detail: "",
      ask: null,
      outcome: { kind: "done", note: "Wrote it.", send: null },
    });
    const end = stepTasks(b, [none, wrote], T).run as TaskRun;
    expect(end.ended).toBe(true);
    // The brief's ✅ as its run writes it; the reply's box still ◌.
    const after = buildSectionTree(doc.replace("brief ◌", "brief ✅"), {
      fileName: "Plan.md",
    }).sections;
    const lines = planLines(end, after, [none, wrote]);
    expect(lines.map((l) => l.state)).toEqual(["done", "done"]);
    expect(planSummary("Week", lines)).toBe("Week · 2 of 2 · done");
  });

  it("counts a ⛔ step that found nothing to do as through too, and keeps it through a rename", () => {
    const blocked = { ...plan, left: [{ path: reply }] };
    const a = stepTasks(blocked, [], T).run as TaskRun;
    const none = run(reply, {
      state: "done",
      detail: "",
      ask: null,
      outcome: { kind: "nothing", note: "", send: null },
    });
    const b = stepTasks(a, [none], T).run as TaskRun;
    const marked = buildSectionTree(doc.replace("customers ◌", "customers ⛔"), {
      fileName: "Plan.md",
    }).sections;
    expect(planLines(b, marked, [none])[0]?.state).toBe("done");
    const renamed = ["Plan", "Week", "Reply to buyers"];
    const moved = remap(b, (p) => (p.join("/") === reply.join("/") ? renamed : null));
    const after = buildSectionTree(doc.replace("Reply to customers", "Reply to buyers"), {
      fileName: "Plan.md",
    }).sections;
    expect(planLines(moved, after, [])[0]?.state).toBe("done");
  });

  it("a skipped step still reads skipped", () => {
    const a = stepTasks(plan, [], T).run as TaskRun;
    const held = { ...a, held: true };
    const skipped = passStep(held, "skipped", "", reply);
    const after = buildSectionTree(doc.replace("customers ◌", "customers ❌"), {
      fileName: "Plan.md",
    }).sections;
    expect(planLines(skipped, after, [])[0]?.state).toBe("skipped");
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
      { path: ["P", "Prep", "B"], waits: false },
      { path: ["P", "Send"], waits: true },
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

describe("Together runs its lanes at once (38.19)", () => {
  // Ship ⇉ › iOS [Build, Submit] · Web [Build, Deploy], then Announce.
  const p = (...n: string[]) => ["Ship", ...n];
  const lane = (l: number) => ({ lane: { group: 1, lane: l } });
  const plan: TaskRun = {
    left: [
      { path: p("Release", "iOS", "Build iOS"), ...lane(2) },
      { path: p("Release", "iOS", "Submit iOS"), ...lane(2) },
      { path: p("Release", "Web", "Build web"), ...lane(5) },
      { path: p("Release", "Web", "Deploy web"), ...lane(5) },
      { path: p("Announce") },
    ],
    current: null,
    doc: "Ship.md",
  };
  const t0 = "2026-12-04T10:00:00.000Z";
  const ended = (path: string[], kind: "done" | "blocked") =>
    ({
      ...run(path, {
        state: kind === "done" ? "done" : "failed",
        detail: "",
        ask: null,
        outcome: { kind, note: "", send: null },
      }),
      startedAt: "2026-12-04T10:00:01.000Z",
    }) as RunView;
  const going = (path: string[]) =>
    ({
      ...run(path, { state: "running", detail: "", ask: null }, true),
      startedAt: "2026-12-04T10:00:01.000Z",
    }) as RunView;

  it("starts each lane's first step at once, never a lane's second before its first", () => {
    const s = stepTasks(plan, [], t0);
    expect(s.starts?.map((x) => x.path.at(-1))).toEqual(["Build iOS", "Build web"]);
    const again = stepTasks(s.run as TaskRun, [going(p("Release", "iOS", "Build iOS"))], t0);
    expect(again.starts ?? []).toEqual([]);
    expect(again.start).toBeNull();
  });

  it("moves a lane on as its step ends, and the next sibling waits for all lanes", () => {
    const a = stepTasks(plan, [], t0).run as TaskRun;
    const b = stepTasks(
      a,
      [ended(p("Release", "iOS", "Build iOS"), "done"), going(p("Release", "Web", "Build web"))],
      t0,
    );
    expect(b.starts?.map((x) => x.path.at(-1))).toEqual(["Submit iOS"]);
    const c = stepTasks(
      b.run as TaskRun,
      [
        ended(p("Release", "iOS", "Build iOS"), "done"),
        ended(p("Release", "iOS", "Submit iOS"), "done"),
        going(p("Release", "Web", "Build web")),
      ],
      t0,
    );
    expect(c.start).toBeNull();
    expect(c.starts ?? []).toEqual([]);
  });

  it("stops a failing lane alone; the other finishes and the next sibling never starts", () => {
    const a = stepTasks(plan, [], t0).run as TaskRun;
    const failed = ended(p("Release", "iOS", "Build iOS"), "blocked");
    const b = stepTasks(a, [failed, ended(p("Release", "Web", "Build web"), "done")], t0);
    expect(b.starts?.map((x) => x.path.at(-1))).toEqual(["Deploy web"]);
    const c = stepTasks(
      b.run as TaskRun,
      [
        failed,
        ended(p("Release", "Web", "Build web"), "done"),
        ended(p("Release", "Web", "Deploy web"), "done"),
      ],
      t0,
    );
    expect(c.start).toBeNull();
    expect(c.run?.held).toBe(true);
    expect(stuck(c.run).map((x) => x.path.at(-1))).toEqual(["Build iOS"]);
    // Skipped, its lane goes on, then the next sibling.
    const d = stepTasks(passStep(c.run as TaskRun, "skipped", ""), [], t0);
    expect(d.starts?.map((x) => x.path.at(-1))).toEqual(["Submit iOS"]);
  });

  it("names every step running at once in the plan's line", () => {
    const a = stepTasks(plan, [], t0).run as TaskRun;
    expect(planSummary("Ship", planLines(a, [], []))).toBe("Ship · 0 of 5 · Build iOS, Build web");
  });

  it("finds the lane a control is for when two are held", () => {
    const r: TaskRun = {
      left: [],
      current: null,
      together: [
        { left: [], current: { path: p("A"), since: t0 }, held: true },
        { left: [], current: { path: p("B"), since: t0 }, held: true },
      ],
    };
    expect(waitingAt(r, null)?.path).toEqual(p("A"));
    expect(waitingAt(r, p("B"))?.path).toEqual(p("B"));
  });

  it("keeps at most the cap running, the rest queued", () => {
    const five: TaskRun = {
      left: [1, 2, 3, 4, 5].map((n) => ({ path: p("Release", `L${String(n)}`, "Go"), ...lane(n) })),
      current: null,
    };
    const s = stepTasks(five, [], t0, 3);
    expect(s.starts).toHaveLength(3);
    const again = stepTasks(s.run as TaskRun, [], t0, 3);
    expect(again.starts ?? []).toHaveLength(0);
  });
});

describe("For each: tasks a step adds under itself run next (38.20)", () => {
  const box = ["Trip", "Write a note per city"];
  const city = (c: string) => [...box, `Write ${c}`];
  const r: TaskRun = {
    left: [{ path: ["Trip", "Pack"] }],
    current: { path: box, since: "2026-12-04T10:00:00.000Z" },
    all: [box, ["Trip", "Pack"]],
  };
  const under = (p: string[]) =>
    p.join("/") === box.join("/") ? [{ path: city("Pune") }, { path: city("Oslo") }] : [];

  it("queues them after the step, in order, before the rest; only once", () => {
    const grown = addSteps(r, under);
    expect(grown.left.map((l) => l.path.at(-1))).toEqual(["Write Pune", "Write Oslo", "Pack"]);
    expect(grown.all).toHaveLength(4);
    expect(addSteps(grown, under)).toBe(grown);
  });

  it("adds none when the step added none", () => {
    expect(addSteps(r, () => [])).toBe(r);
  });

  it("queues them in the step's own lane", () => {
    const lanes: TaskRun = {
      left: [],
      current: null,
      all: [box],
      together: [
        { left: [], current: { path: box, since: "2026-12-04T10:00:00.000Z" } },
        { left: [{ path: ["Trip", "Other"] }], current: null },
      ],
    };
    const grown = addSteps(lanes, under);
    expect(grown.together?.[0]?.left.map((l) => l.path.at(-1))).toEqual([
      "Write Pune",
      "Write Oslo",
    ]);
    expect(grown.together?.[1]?.left).toHaveLength(1);
  });
});

describe("A usage limit holds the plan until it resets (38.25)", () => {
  const p = (...n: string[]) => ["Ship", ...n];
  const t0 = "2026-12-04T10:00:00.000Z";
  const resets = "2026-12-04T13:30:00.000Z";
  const hit = (path: string[], at: string | null = resets) =>
    ({
      ...run(path, { state: "failed", detail: "", ask: null, limit: { resets: at } }),
      startedAt: "2026-12-04T10:00:01.000Z",
    }) as RunView;

  it("holds on the step, says when it starts again, and runs it again on reset", () => {
    const r = stepTasks({ left: [{ path: invite }, { path: post }], current: null }, [], t0)
      .run as TaskRun;
    const held = stepTasks(r, [hit(invite)], t0);
    expect(held.start).toBeNull();
    expect(limited(held.run, [hit(invite)])).toEqual([{ path: invite, resets }]);
    const lines = planLines(held.run as TaskRun, sections, [hit(invite)]);
    expect(lines.find((l) => l.current)).toMatchObject({ state: "limit", resets });
    expect(planSummary("Launch day", lines)).toMatch(
      /^Launch day · 0 of 2 · Usage limit · starts again /,
    );
    // What the reset timer does: the step first of what's left, started anew.
    expect(stepTasks(retryStep(held.run as TaskRun, invite), [hit(invite)], t0).start).toEqual(
      invite,
    );
  });

  it("with no reset time, says so and waits for the person", () => {
    const r = stepTasks({ left: [{ path: invite }], current: null }, [], t0).run as TaskRun;
    const held = stepTasks(r, [hit(invite, null)], t0).run as TaskRun;
    expect(limited(held, [hit(invite, null)])).toEqual([{ path: invite, resets: null }]);
    expect(planSummary("Launch day", planLines(held, sections, [hit(invite, null)]))).toContain(
      "Invite the team to the demo hit the usage limit",
    );
  });

  it("starts no other lane past a limit; one failing for another reason doesn't stop them", () => {
    const four: TaskRun = {
      left: [1, 2, 3, 4].map((n) => ({
        path: p("Release", `L${String(n)}`),
        lane: { group: 1, lane: n },
      })),
      current: null,
    };
    const a = stepTasks(four, [], t0, 2).run as TaskRun;
    const limitedNow = stepTasks(a, [hit(p("Release", "L1"))], t0, 2);
    expect(limitedNow.starts ?? []).toEqual([]);
    const failed = {
      ...run(p("Release", "L1"), { state: "failed", detail: "", ask: null }),
      startedAt: "2026-12-04T10:00:01.000Z",
    } as RunView;
    expect(stepTasks(a, [failed], t0, 2).starts?.map((x) => x.path.at(-1))).toEqual(["L3"]);
  });
});

describe("check before start (38.26)", () => {
  const problem = {
    path: invite,
    tool: "Google Calendar",
    why: "sign-in" as const,
    connect: null,
  };
  const r: TaskRun = {
    left: [{ path: invite }, { path: post }],
    current: null,
    all: [invite, post],
    check: [problem],
  };
  const t0 = "2026-12-04T10:00:00.000Z";

  it("starts nothing while a task's tool can't be used, and gives way to a new Execute", () => {
    expect(stepTasks(r, [], t0)).toMatchObject({ start: null, run: r });
    expect(idle(r, null)).toBe(true);
  });

  it("starts once the tool is ready, every task in its place", () => {
    const ready = recheck(r, []);
    expect(ready.check).toBeNull();
    expect(stepTasks(ready, [], t0).start).toEqual(invite);
    expect(recheck(r, [problem])).toBe(r);
  });

  it("on Skip runs the rest without it", () => {
    const rest = skipChecked(r);
    expect(rest).toMatchObject({ left: [{ path: post }], all: [post], check: null });
    expect(stepTasks(rest, [], t0).start).toEqual(post);
  });
});

describe("a plan kept by section ID (38.8)", () => {
  it("follows a renamed step and box, and keeps a path it can't place", () => {
    const renamed = ["Plan", "Launch day", "Invite the whole team to the demo"];
    const r: TaskRun = {
      left: [{ path: post }],
      current: { path: invite, since: "t" },
      box: ["Plan", "Launch day"],
      all: [invite, post],
    };
    const moved = remap(r, (p) => (p.join("/") === invite.join("/") ? renamed : null));
    expect(moved.current?.path).toEqual(renamed);
    expect(moved.all).toEqual([renamed, post]);
    expect(moved.left).toEqual([{ path: post }]);
    expect(pathsOf(moved)).toContainEqual(renamed);
    expect(pathsOf(moved)).not.toContainEqual(invite);
  });
});

describe("A step waits for a free run (Design - Several Plans)", () => {
  const T = "2026-12-19T10:00:00.000Z";
  const plan: TaskRun = {
    left: [{ path: post }],
    current: { path: invite, since: T },
    all: [invite, post],
  };

  it("goes back to the front of its plan, and the plan says since when", () => {
    const back = requeue(plan, invite, T);
    expect(back).toMatchObject({ current: null, queued: T });
    expect(back.left.map((s) => s.path)).toEqual([invite, post]);
    // Turned away again later: it still waits from the first time.
    const retriedRun = stepTasks(back, [], T).run;
    if (!retriedRun) throw new Error("no plan");
    const again = requeue(
      { ...retriedRun, current: { path: invite, since: "2026-12-19T10:05:00.000Z" } },
      invite,
      "2026-12-19T10:05:00.000Z",
    );
    expect(again.queued).toBe(T);
  });

  it("reads as waiting for a free run in its checklist and its line", () => {
    const back = requeue(plan, invite, T);
    const lines = planLines(back, sections, []);
    expect(lines.find((l) => l.path.join() === invite.join())?.state).toBe("queued");
    expect(planSummary("Launch day", lines)).toBe("Launch day · 0 of 2 · Waits for a free run");
  });

  it("starts the step again when asked, and stops waiting once its run is going", () => {
    const back = requeue(plan, invite, T);
    const tried = stepTasks(back, [], T);
    expect(tried.start).toEqual(invite);
    if (!tried.run) throw new Error("no plan");
    // Its chat, started after the step was asked to start.
    const started = {
      ...run(invite, { state: "running", detail: "", ask: null }, true),
      startedAt: "2026-12-19T10:00:05.000Z",
    } as RunView;
    const going = stepTasks(tried.run, [started], T);
    expect(going.run?.queued).toBeNull();
  });

  it("puts a lane's step back in its lane", () => {
    const lanes: TaskRun = {
      left: [],
      current: null,
      together: [
        { left: [], current: { path: invite, since: T } },
        { left: [], current: { path: post, since: T } },
      ],
    };
    const back = requeue(lanes, post, T);
    expect(back.together?.[1]).toMatchObject({ current: null, left: [{ path: post }] });
    expect(queuedNext(back)).toEqual([post]);
  });
});

describe("A step turned away keeps what it was given (Design - Several Plans)", () => {
  const T = "2026-12-19T10:00:00.000Z";
  it("keeps the note it was given", () => {
    const plan: TaskRun = { left: [], current: { path: invite, since: T } };
    expect(requeue(plan, invite, T, "shorter, please").left[0]).toMatchObject({
      path: invite,
      note: "shorter, please",
    });
  });

  it("stops waiting once every lane's next step has started", () => {
    const back = requeue(
      {
        left: [],
        current: null,
        together: [
          { left: [], current: { path: invite, since: T } },
          { left: [], current: { path: post, since: T } },
        ],
      },
      post,
      T,
    );
    const again = stepTasks(back, [], T, 3);
    expect(again.starts?.map((s) => s.path)).toEqual([post]);
    expect(again.run?.queued).toBeNull();
  });
});
