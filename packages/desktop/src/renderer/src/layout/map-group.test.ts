import { describe, expect, it } from "vitest";
import { branches, pickAfter, shiftClicked, tops, touched } from "./map-group.ts";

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

  it("Shift-click adds the one clicked to those picked, or takes it out, as on Miro and Figma", () => {
    expect([...shiftClicked(["growth"], "pricing")]).toEqual(["growth", "pricing"]);
    // Never what lies between: g1 and g2 stay out.
    expect([...shiftClicked(["growth"], "pricing")]).not.toContain("g1");
    // One already picked leaves; the rest stay.
    expect([...shiftClicked(["growth", "pricing", "th"], "pricing")]).toEqual(["growth", "th"]);
    expect([...shiftClicked([], "th")]).toEqual(["th"]);
    expect(shiftClicked(["th"], "th").size).toBe(0);
  });

  it("picks whatever it is given but the title: a chat's label too", () => {
    expect(touched(boxes, { x0: -100, y0: -200, x1: 700, y1: 200 })).toEqual([
      "growth",
      "g1",
      "g2",
      "pricing",
      "th",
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

describe("what is picked after a delete", () => {
  const at = (
    id: string,
    index: number,
    x: number,
    y: number,
    parent: string | null,
    side = 1,
  ) => ({
    id,
    kind: "section",
    index,
    parent,
    side,
    x,
    y,
    w: 100,
    h: 40,
  });
  const map = [
    at("t", 0, 0, 0, null, 0),
    at("a", 1, 300, 0, "t"),
    at("a1", 2, 520, -60, "a"),
    at("a2", 3, 520, -20, "a"),
    at("a3", 4, 520, 20, "a"),
    at("a4", 5, 520, 60, "a"),
    at("left", 6, -300, 0, "t", -1),
  ];

  it("is the next one below, beside it", () => {
    expect(pickAfter(map, ["a2"])?.id).toBe("a3");
  });

  it("is the one above when it was the last", () => {
    expect(pickAfter(map, ["a4"])?.id).toBe("a3");
  });

  it("is the box it was under when nothing is left beside it", () => {
    expect(pickAfter(map.slice(0, 3), ["a1"])?.id).toBe("a");
    // The title's other side is not beside it.
    expect(pickAfter(map, ["a"])?.id).toBe("t");
  });

  it("is below the lowest of several deleted together", () => {
    expect(pickAfter(map, ["a1", "a2"])?.id).toBe("a3");
    expect(pickAfter(map, ["a3", "a4"])?.id).toBe("a2");
  });
});
