import { describe, expect, it } from "vitest";
import { planNews } from "./plan-news.ts";
import type { PlanLine } from "./task-run.ts";

const line = (
  name: string,
  state: PlanLine["state"],
  current = false,
  resets?: string,
): PlanLine => ({
  path: ["Launch", name],
  depth: 0,
  state,
  current,
  ...(resets ? { resets } : {}),
});
const at = (...names: string[]) => names.map((n) => ["Launch", n]);

describe("what a plan tells the person (38.24)", () => {
  const before = { lines: [line("Cover", "running", true), line("Post", "todo")], ended: false };

  it("says a step newly needing them, failed, asking or limited, and opens that step", () => {
    const now = [line("Cover", "needs", true), line("Post", "todo")];
    expect(planNews("Launch", before, now, false, at("Cover"))).toEqual({
      title: "Launch",
      body: "Cover needs you",
      path: ["Launch", "Cover"],
    });
    const one = (state: PlanLine["state"], resets?: string) =>
      planNews("Launch", before, [line("Cover", state, true, resets)], false, at("Cover"))?.body;
    expect(one("failed")).toBe("Cover failed");
    expect(one("asks")).toBe("Cover asks you before it runs");
    expect(one("limit", "2030-01-02T08:30:00Z")).toMatch(
      /^Cover hit the usage limit; the plan starts again at /,
    );
  });

  it("says every step that stopped at once, in one", () => {
    const lanes = [line("Cover", "asks", true), line("Copy", "asks", true)];
    expect(planNews("Launch", before, lanes, false, at("Cover", "Copy"))?.body).toBe(
      "Cover asks you before it runs · Copy asks you before it runs",
    );
  });

  it("says nothing new twice, nor for a step the plan isn't held on", () => {
    const held = [line("Cover", "needs", true)];
    expect(planNews("Launch", { lines: held, ended: false }, held, false, at("Cover"))).toBeNull();
    expect(planNews("Launch", null, [line("Cover", "running", true)], false, [])).toBeNull();
    // A blocked mark read before the plan holds there: not told until it does.
    expect(planNews("Launch", before, [line("Cover", "failed", true)], false, [])).toBeNull();
  });

  it("says the plan done once, by how many steps it went through", () => {
    const all = [line("Cover", "done"), line("Post", "skipped"), line("Mail", "todo")];
    const going = { lines: [line("Mail", "running", true)], ended: false };
    expect(planNews("Launch", going, all, true, [], 2)).toEqual({
      title: "Launch",
      body: "Plan done · 2 of 3",
      path: null,
    });
    expect(planNews("Launch", { lines: all, ended: true }, all, true, [], 3)).toBeNull();
  });
});
