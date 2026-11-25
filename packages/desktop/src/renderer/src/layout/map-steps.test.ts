import { describe, expect, it } from "vitest";
import type { Box } from "./map-boxes.ts";
import { layoutOf, noteAction, recordLayout, stepsOf } from "./map-steps.ts";

const box = (id: string, x: number, parent: string | null = "s0"): Box =>
  ({ id, kind: "section", heading: id, parent, side: 1, x, y: 0, w: 80, h: 30 }) as Box;

describe("map steps", () => {
  it("keeps each change with the boxes it touched, before and after, named by the action", () => {
    const doc = "Steps.md";
    recordLayout(doc, [box("s0", 0, null), box("a", 100)]);
    expect(stepsOf(doc)).toEqual([]);
    noteAction("Move “a”");
    recordLayout(doc, [box("s0", 0, null), box("a", 140)]);
    recordLayout(doc, [box("s0", 0, null), box("a", 140)]);
    recordLayout(doc, [box("s0", 0, null), box("a", 140), box("t", 300, "a")]);
    const s = stepsOf(doc);
    expect(s.map((x) => x.action)).toEqual(["Move “a”", "changed"]);
    expect(s[0]?.before.map((b) => b.x)).toEqual([100]);
    expect(s[0]?.after.map((b) => b.x)).toEqual([140]);
    expect(s[1]?.after.map((b) => b.id)).toEqual(["t"]);
    expect(layoutOf(doc)).toHaveLength(3);
  });

  it("keeps the last 30 only", () => {
    const doc = "Many.md";
    for (let i = 0; i < 40; i++) recordLayout(doc, [box("a", i)]);
    expect(stepsOf(doc)).toHaveLength(30);
    expect(stepsOf(doc).at(-1)?.after[0]?.x).toBe(39);
  });
});
