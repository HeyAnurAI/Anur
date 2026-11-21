import { describe, expect, it } from "vitest";
import { offsetsOf } from "./map-moves.ts";

const boxes = [
  { id: "s:title", kind: "section", parent: null },
  { id: "s:plan", kind: "section", parent: "s:title" },
  { id: "s:plan-sub", kind: "section", parent: "s:plan" },
  { id: "t:ask", kind: "thread", parent: "s:plan" },
  { id: "o:fly", kind: "option", parent: "t:ask" },
  { id: "t:explore", kind: "thread", parent: "o:fly" },
  { id: "o:fly-eu", kind: "option", parent: "t:explore" },
  { id: "o:render", kind: "option", parent: "t:ask" },
  { id: "s:other", kind: "section", parent: "s:title" },
];

describe("how far boxes are moved from the layout", () => {
  it("moves a choice and what hangs off it, and nothing beside it", () => {
    const at = offsetsOf(boxes, { "o:fly": { x: 40, y: -10 } }, null);
    expect(at.get("o:fly")).toEqual({ dx: 40, dy: -10 });
    expect(at.get("o:fly-eu")).toEqual({ dx: 40, dy: -10 });
    expect(at.has("o:render")).toBe(false);
    expect(at.has("t:ask")).toBe(false);
  });

  it("carries a section's subsections, threads and choices with it, adding up offsets", () => {
    const at = offsetsOf(boxes, { "s:plan": { x: 30, y: 60 }, "o:fly": { x: 5, y: 0 } }, null);
    for (const id of ["s:plan", "s:plan-sub", "t:ask", "o:render"])
      expect(at.get(id)).toEqual({ dx: 30, dy: 60 });
    expect(at.get("o:fly-eu")).toEqual({ dx: 35, dy: 60 });
    expect(at.has("s:other")).toBe(false);
    expect(at.has("s:title")).toBe(false);
  });

  it("adds a drag in progress to where the box was put", () => {
    const at = offsetsOf(boxes, { "o:fly": { x: 40, y: 0 } }, { id: "s:plan", dx: 5, dy: 5 });
    expect(at.get("t:explore")).toEqual({ dx: 45, dy: 5 });
    expect(at.get("s:plan-sub")).toEqual({ dx: 5, dy: 5 });
  });
});
