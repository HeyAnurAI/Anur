import { describe, expect, it } from "vitest";
import { branches, tops, touched } from "./map-group.ts";

const box = (id: string, index: number, x: number, y: number, parent: string | null = "t") => ({
  id,
  kind: "section",
  index,
  parent,
  x,
  y,
  w: 100,
  h: 40,
});
const boxes = [
  box("t", 0, 0, 0, null),
  box("growth", 1, 300, -60),
  box("g1", 2, 520, -90, "growth"),
  box("g2", 3, 520, -30, "growth"),
  box("pricing", 4, 300, 40),
  { ...box("th", 4, 520, 40, "pricing"), kind: "thread" },
];

describe("several sections picked together", () => {
  it("picks every section the selection box touches, drawn either way", () => {
    // From below right up to above left: the edge of a box is enough.
    expect(touched(boxes, { x0: 600, y0: -5, x1: 345, y1: -120 })).toEqual(["growth", "g1", "g2"]);
    expect(touched(boxes, { x0: 345, y0: -120, x1: 600, y1: -5 })).toEqual(["growth", "g1", "g2"]);
    expect(touched(boxes, { x0: 351, y0: -120, x1: 460, y1: 100 })).toEqual([]);
  });

  it("never picks the title, a chat or a choice", () => {
    expect(touched(boxes, { x0: -100, y0: -200, x1: 700, y1: 200 })).toEqual([
      "growth",
      "g1",
      "g2",
      "pricing",
    ]);
  });

  it("moves a section once, with all under it", () => {
    const ids = new Set(["g2", "pricing", "growth", "t"]);
    expect(tops(boxes, ids).map((b) => b.id)).toEqual(["growth", "pricing"]);
    expect(tops(boxes, new Set(["g2", "g1"])).map((b) => b.id)).toEqual(["g1", "g2"]);
  });

  it("knows everything that goes with the picked ones", () => {
    expect([...branches(boxes, ["growth"])]).toEqual(["growth", "g1", "g2"]);
    expect([...branches(boxes, ["g1", "pricing"])]).toEqual(["g1", "pricing", "th"]);
  });
});
