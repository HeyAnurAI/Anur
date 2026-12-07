import { describe, expect, it } from "vitest";
import { frameOf, presentSteps } from "./present.ts";

const box = (id: string, parent: string | null, index: number, x = 0, kind = "section") => ({
  id,
  kind,
  side: parent === null ? 0 : 1,
  index,
  parent,
  x,
  y: 0,
  w: 100,
  h: 30,
});

describe("presenting a map (36.2)", () => {
  const boxes = [
    box("root", null, 0),
    box("pricing", "root", 3),
    box("goal", "root", 1),
    box("goal-a", "goal", 2),
    box("pricing-a", "pricing", 4),
    box("chat", "goal", 5, 0, "thread"),
  ];

  it("shows the whole map, then each branch of the title in the doc's order", () => {
    const steps = presentSteps(boxes, (b) => b.id);
    expect(steps.map((s) => s.name)).toEqual(["root", "goal", "pricing"]);
    expect([...(steps[1]?.shown ?? [])]).toEqual(["goal", "goal-a"]);
    expect([...(steps[0]?.shown ?? [])].sort()).toEqual(
      ["goal", "goal-a", "pricing", "pricing-a", "root"].sort(),
    );
  });

  it("has no steps without a title", () => {
    expect(presentSteps([], (b) => b.id)).toEqual([]);
  });

  it("frames a branch in the middle of the screen, never blown up past 1.6", () => {
    const f = frameOf([box("a", "root", 1, 500)], new Set(["a"]), 1200, 800);
    expect(f?.z).toBe(1.6);
    // Its centre lands in the middle across, and in the room above the bar.
    expect((f?.x ?? 0) + 500 * (f?.z ?? 0)).toBe(600);
  });
});
