import { describe, expect, it } from "vitest";
import { dropSlot } from "./map-reorder.ts";

const box = (id: string, index: number, y: number, side = 1, parent: string | null = "t") => ({
  id,
  kind: "section",
  index,
  parent,
  side,
  x: 300,
  y,
  w: 160,
  h: 40,
});
// Title, three sections on the right, one on the left, and a thread.
const boxes = [
  box("t", 0, 100, 0, null),
  box("growth", 1, 0),
  box("pricing", 2, 60),
  box("risks", 3, 120),
  box("audience", 4, 60, -1),
  { ...box("th", 0, 0), kind: "thread", parent: "pricing" },
];

describe("where a dragged section lands", () => {
  it("goes before the sibling now under it, with the line between the two", () => {
    const d = dropSlot(boxes, "risks", 30);
    expect(d).toMatchObject({ before: 2, after: null });
    expect(d?.line.y).toBe(50);
  });

  it("goes after the last when dragged below every sibling", () => {
    expect(dropSlot(boxes, "growth", 200)).toMatchObject({ before: null, after: 3 });
  });

  it("is nothing when it crossed no sibling, however far it moved sideways", () => {
    expect(dropSlot(boxes, "pricing", 70)).toBeNull();
    expect(
      dropSlot([...boxes.slice(0, 3), { ...box("risks", 3, 120), x: 900 }], "risks", 125),
    ).toBeNull();
  });

  it("ignores the other side, other kinds, and the title", () => {
    expect(dropSlot(boxes, "audience", -50)).toBeNull();
    expect(dropSlot(boxes, "t", 0)).toBeNull();
    expect(dropSlot(boxes, "th", 500)).toBeNull();
  });

  it("is a free move, not a reorder, when dropped away from the siblings' column", () => {
    expect(dropSlot(boxes, "risks", 30, 300)).toMatchObject({ before: 2 });
    expect(dropSlot(boxes, "risks", 30, 300 + 159)).toMatchObject({ before: 2 });
    expect(dropSlot(boxes, "risks", 30, 300 + 160)).toBeNull();
    expect(dropSlot(boxes, "risks", 30, 300 - 400)).toBeNull();
  });
});
