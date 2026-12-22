import { describe, expect, it } from "vitest";
import { choiceActs, choicePress, taskExecutes, type OptionSet } from "./map-acts.ts";

const set = (o: Partial<OptionSet> = {}): OptionSet => ({
  heading: "Retry strategy",
  used: null,
  added: [],
  explored: [],
  options: [{ id: "a" }, { id: "b" }],
  ...o,
});

describe("a choice's buttons on the map (31.1)", () => {
  it("offers Keep and Drop, the one gesture for anything faint", () => {
    expect(choiceActs({})).toEqual({ keep: "Keep", drop: true });
    expect(choiceActs({ several: true })).toEqual({ keep: "Keep", drop: true });
  });

  it("offers only Keep on one already dropped or passed over", () => {
    expect(choiceActs({ skipped: true })).toEqual({ keep: "Keep", drop: false });
    expect(choiceActs({ notPicked: true })).toEqual({ keep: "Keep", drop: false });
  });

  it("offers nothing while the agent is exploring it", () => {
    expect(choiceActs({ exploring: true })).toBeNull();
  });
});

describe("Execute on a task's bar", () => {
  const idle = { running: false, sends: false };

  it("shows on every open task, one a person marked In progress too", () => {
    for (const status of ["pending", "in_progress", "blocked"] as const)
      expect(taskExecutes({ status, ...idle })).toBe(true);
  });

  it("is gone on a closed task and on a box that's no task", () => {
    for (const status of ["done", "cancelled", null, undefined] as const)
      expect(taskExecutes({ status, ...idle })).toBe(false);
  });

  it("is gone while its run goes, so it never starts twice", () => {
    expect(taskExecutes({ status: "in_progress", ...idle, running: true })).toBe(false);
    expect(taskExecutes({ status: "pending", ...idle, running: true })).toBe(false);
  });

  it("gives way to Send while what its run made waits to go out", () => {
    expect(taskExecutes({ status: "in_progress", ...idle, sends: true })).toBe(false);
  });
});

describe("pressing one (30.32)", () => {
  it("puts the choice under its decision's heading, as the card's Use does", () => {
    expect(choicePress(set(), "a", "use")).toEqual({
      kind: "use",
      how: "replace",
      heading: "Retry strategy",
    });
  });

  it("keeps one passed over beside the pick, never in its place, and does nothing for the pick", () => {
    expect(choicePress(set({ used: "a" }), "b", "use")).toEqual({
      kind: "use",
      how: "also",
      heading: "Retry strategy",
    });
    expect(choicePress(set({ used: "a" }), "a", "use")).toBeNull();
    expect(choicePress(set({ used: "a", added: ["b"] }), "b", "use")).toBeNull();
  });

  it("adds a part as its own subsection, once", () => {
    const parts = set({ several: true, heading: null });
    expect(choicePress(parts, "a", "use")).toEqual({
      kind: "use",
      how: "subsection",
      heading: null,
    });
    expect(choicePress({ ...parts, added: ["a"] }, "a", "use")).toBeNull();
  });

  it("adds a part under its set's heading when it has one", () => {
    expect(choicePress(set({ several: true, heading: "Launch date" }), "a", "use")).toEqual({
      kind: "use",
      how: "subsection",
      heading: "Launch date",
    });
  });

  it("explores one not explored yet, and ignores an option not in the set", () => {
    expect(choicePress(set(), "a", "explore")).toEqual({ kind: "explore" });
    expect(choicePress(set({ explored: ["a"] }), "a", "explore")).toBeNull();
    expect(choicePress(set(), "z", "use")).toBeNull();
  });
});

describe("dropping one (31.1)", () => {
  it("drops a part or a choice not kept or dropped yet", () => {
    const parts = set({ several: true, heading: null });
    expect(choicePress(parts, "a", "skip")).toEqual({ kind: "skip" });
    expect(choicePress(set(), "a", "skip")).toEqual({ kind: "skip" });
    expect(choicePress({ ...parts, added: ["a"] }, "a", "skip")).toBeNull();
    expect(choicePress({ ...parts, skipped: ["a"] }, "a", "skip")).toBeNull();
    expect(choicePress(set({ used: "a" }), "a", "skip")).toBeNull();
  });
});
