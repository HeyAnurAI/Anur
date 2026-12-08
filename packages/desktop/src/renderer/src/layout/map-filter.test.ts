import { describe, expect, it } from "vitest";
import {
  NO_FILTER,
  byBranch,
  filterCount,
  filterFrom,
  filtering,
  shownBy,
  toggled,
  type MapFilter,
} from "./map-filter.ts";

const f = (over: Partial<MapFilter>): MapFilter => ({ ...NO_FILTER, ...over });

describe("the map's View filter", () => {
  it("fades nothing until something is picked", () => {
    expect(filtering(NO_FILTER)).toBe(false);
    expect(shownBy(NO_FILTER, {})).toBe(true);
    expect(shownBy(NO_FILTER, undefined)).toBe(true);
    expect(shownBy(NO_FILTER, { status: "done" })).toBe(true);
  });

  it("shows the tasks with any of the picked priorities, and fades the rest", () => {
    const high = f({ priority: ["high", "one-thing"] });
    expect(shownBy(high, { status: "pending", priority: "high" })).toBe(true);
    expect(shownBy(high, { status: "pending", priority: "one-thing" })).toBe(true);
    expect(shownBy(high, { status: "pending", priority: "low" })).toBe(false);
    expect(shownBy(high, { status: "pending" })).toBe(false);
    // A plain section has no marks to match: it fades, so the tasks stand out.
    expect(shownBy(high, {})).toBe(false);
    expect(shownBy(high, { priority: "high" })).toBe(false);
  });

  it("asks for every mark picked: a priority and an owner together", () => {
    const mine = f({ priority: ["high"], owner: ["sam"] });
    expect(shownBy(mine, { status: "pending", priority: "high", owner: "sam" })).toBe(true);
    expect(shownBy(mine, { status: "pending", priority: "high", owner: "riya" })).toBe(false);
    expect(shownBy(mine, { status: "pending", priority: "low", owner: "sam" })).toBe(false);
  });

  it("finds the tasks nobody has, or with no priority", () => {
    expect(shownBy(f({ owner: ["none"] }), { status: "pending" })).toBe(true);
    expect(shownBy(f({ owner: ["none"] }), { status: "pending", owner: "sam" })).toBe(false);
    expect(shownBy(f({ priority: ["none", "low"] }), { status: "blocked" })).toBe(true);
  });

  it("picks and unpicks a value, and counts the marks asked about", () => {
    const one = toggled(NO_FILTER, "priority", "high");
    expect(one.priority).toEqual(["high"]);
    expect(toggled(one, "priority", "high").priority).toEqual([]);
    expect(toggled(one, "priority", "low").priority).toEqual(["high", "low"]);
    expect(filterCount(NO_FILTER)).toBe(0);
    expect(filterCount(f({ priority: ["high", "low"], owner: ["sam"] }))).toBe(2);
  });

  it("lists tasks under the first-level box each sits in, in the page's order", () => {
    const rows = [
      { id: "a", branch: "Launch day" },
      { id: "b", branch: "Launch day" },
      { id: "c", branch: "Channels" },
      { id: "d", branch: "" },
      { id: "e", branch: "Launch day" },
    ];
    expect(byBranch(rows).map((g) => [g.branch, g.rows.map((r) => r.id).join("")])).toEqual([
      ["Launch day", "ab"],
      ["Channels", "c"],
      ["", "d"],
      // Not gathered with the first run: the page's order is kept.
      ["Launch day", "e"],
    ]);
    expect(byBranch([])).toEqual([]);
  });

  it("reads back only what a filter is", () => {
    expect(filterFrom(null)).toEqual(NO_FILTER);
    expect(filterFrom("x")).toEqual(NO_FILTER);
    expect(filterFrom({ priority: ["high", 3], owner: "sam", extra: true })).toEqual(
      f({ priority: ["high"] }),
    );
    expect(filterFrom({ status: ["done"] })).toEqual(f({ status: ["done"] }));
  });
});
