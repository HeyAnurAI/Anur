import { describe, expect, it } from "vitest";
import type { Seen } from "./action-match.ts";
import { taskReader } from "./task-told.ts";

const seen: Seen = {
  picked: [],
  boxes: [
    { id: "t", name: "Launch", parent: null },
    { id: "risks", name: "Risks", parent: "t" },
    { id: "load", name: "Load test", parent: "risks", status: "pending" },
    { id: "freeze", name: "Feature freeze", parent: "risks", status: "pending" },
    { id: "email", name: "Write the launch email", parent: "t", status: "pending" },
    { id: "pricing", name: "Pricing", parent: "t" },
    { id: "idea", name: "Referral credit", parent: "pricing", offered: true },
  ],
};
const read = (line: string) => taskReader.read(line, seen);
const run = (targets: string[], text?: string) => ({
  kind: "run",
  calls: [{ id: "box.execute", targets, ...(text ? { text } : {}) }],
});

describe("execute on a task always starts a run", () => {
  it("reads a task named whole, however it is asked", () => {
    expect(read("Execute write the launch email.")).toEqual(run(["email"]));
    expect(read("Can you run the load test?")).toEqual(run(["load"]));
    expect(read("okay let's execute load test")).toEqual(run(["load"]));
    expect(read("do the load test")).toEqual(run(["load"]));
    // A word of the name misheard: the rest of the name carries it.
    expect(read("Execute right the launch email.")).toEqual(run(["email"]));
  });

  it("reads a box with tasks under it, and all the tasks under one", () => {
    expect(read("execute risks")).toEqual(run(["risks"]));
    expect(read("Execute all the tasks under risks")).toEqual(run(["load", "freeze"]));
  });

  it("takes what the person adds about how as the run's note", () => {
    expect(read("Execute write the launch email, but keep it only as a draft")).toEqual(
      run(["email"], "but keep it only as a draft"),
    );
    expect(read("run the load test without touching production")).toEqual(
      run(["load"], "without touching production"),
    );
  });

  it("leaves everything else for the next reader", () => {
    // Not a task, and no tasks under it: the chat's agent may just do it.
    expect(read("execute pricing")).toBe("unsure");
    // An idea not kept is no task.
    expect(read("execute referral credit")).toBe("unsure");
    // Other sentences that start with the same words.
    expect(read("run me through the load test")).toBe("unsure");
    expect(read("run me through risks")).toBe("unsure");
    expect(read("run through load test")).toBe("unsure");
    expect(read("run through the risks with me")).toBe("unsure");
    expect(read("start thinking about risks")).toBe("unsure");
    expect(read("do you think the load test is ready")).toBe("unsure");
    expect(read("start with the load test results in mind")).toBe("unsure");
    expect(read("execute the load test results look odd")).toBe("unsure");
    expect(read("how is the load test going")).toBe("unsure");
    expect(read("tell me about the load test")).toBe("unsure");
  });
});
