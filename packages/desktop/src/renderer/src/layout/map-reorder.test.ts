import { describe, expect, it } from "vitest";
import { dropSlot } from "./map-reorder.ts";

const box = (
  id: string,
  index: number,
  x: number,
  y: number,
  side: number,
  parent: string | null = "t",
) => ({
  id,
  kind: "section",
  index,
  parent,
  side,
  x,
  y,
  w: 160,
  h: 40,
});
// Clockwise, as the page reads: Growth, Pricing, Risks down the right; then
// Launch steps, Audience up the left. A subsection under Growth, and a thread.
const boxes = [
  box("t", 0, 0, 0, 0, null),
  box("growth", 1, 300, -60, 1),
  box("pricing", 2, 300, 0, 1),
  box("risks", 3, 300, 60, 1),
  box("launch", 4, -300, 30, -1),
  box("audience", 5, -300, -30, -1),
  box("g1", 6, 520, -90, 1, "growth"),
  box("g2", 7, 520, -30, 1, "growth"),
  { ...box("th", 0, 520, 0, 1, "pricing"), kind: "thread" },
];

describe("where a dragged section lands", () => {
  it("goes before the sibling now under it, or after the last", () => {
    expect(dropSlot(boxes, "risks", -30, 300)).toEqual({ before: 2, after: null });
    expect(dropSlot(boxes, "growth", 100, 300)).toEqual({ before: null, after: 3 });
  });

  it("is nothing when it crossed no sibling, or was dropped away from their column", () => {
    expect(dropSlot(boxes, "pricing", 5, 300)).toBeNull();
    expect(dropSlot(boxes, "risks", -30, 300 + 170)).toBeNull();
  });

  it("reads the left side bottom up: dropped at its top, it's last on the page", () => {
    expect(dropSlot(boxes, "launch", -60, -300)).toEqual({ before: null, after: 5 });
  });

  it("crosses to the other side, landing between the two it was dropped between", () => {
    // Between Audience (above) and Launch steps (below) on the left: after Launch, before Audience.
    expect(dropSlot(boxes, "pricing", 0, -300)).toEqual({ before: 5, after: null, side: -1 });
    // Between Growth and Pricing on the right.
    expect(dropSlot(boxes, "audience", -30, 300)).toEqual({ before: 2, after: null, side: 1 });
  });

  it("crosses to an empty side: the left is the end of the page, the right its start", () => {
    const right = boxes.filter((b) => b.side !== -1);
    expect(dropSlot(right, "growth", 0, -300)).toEqual({ before: null, after: 3, side: -1 });
    const left = boxes.filter((b) => b.side !== 1 || b.id === "growth");
    expect(dropSlot(left, "launch", 0, 300)).toMatchObject({ side: 1 });
  });

  it("keeps a subsection on its side, and ignores other kinds and the title", () => {
    expect(dropSlot(boxes, "g2", -100, -300)).toBeNull();
    expect(dropSlot(boxes, "g2", -100, 520)).toEqual({ before: 6, after: null });
    expect(dropSlot(boxes, "t", 0, 0)).toBeNull();
    expect(dropSlot(boxes, "th", 500, 520)).toBeNull();
  });
});
