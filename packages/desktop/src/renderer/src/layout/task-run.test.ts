import { buildSectionTree } from "@anur/core";
import { describe, expect, it } from "vitest";
import type { ThreadView } from "../../../shared/ipc-contract.ts";
import { canExecute, stepTasks, type TaskRun } from "./task-run.ts";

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

  it("stops when a task waits on the person or is blocked, so none runs past it", () => {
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
        run: null,
        start: null,
      });
    }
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
