import { describe, expect, it } from "vitest";
import { curveY, FOLD_OUT, lineY, LINE_W, sideways, type Shape } from "./map-lines.ts";

const box = (x: number, y: number, o: Partial<Shape> = {}): Shape => ({
  x,
  y,
  w: 100,
  h: 34,
  ...o,
});
const text = (x: number, y: number): Shape => ({ x, y, w: 82, h: 26, textual: true });

describe("where a line meets a box", () => {
  it("meets a box at its middle", () => {
    expect(lineY(box(0, 40))).toBe(40);
  });

  it("meets a text heading at the middle of its underline, not its bottom edge", () => {
    expect(lineY(text(0, 40))).toBeCloseTo(40 + 13 - LINE_W / 2);
  });
});

describe("a sideways line", () => {
  it("leaves and arrives at its ends' heights, and is halfway up in the middle", () => {
    expect(curveY(0, 0, 72, 13, 0)).toBeCloseTo(0);
    expect(curveY(0, 0, 72, 13, 72)).toBeCloseTo(13);
    expect(curveY(0, 0, 72, 13, 36)).toBeCloseTo(6.5);
  });

  it("is level between two headings in a row", () => {
    expect(curveY(0, 12.45, 72, 12.45, 34)).toBeCloseTo(12.45);
  });

  it("runs the same to the left", () => {
    expect(curveY(0, 0, -72, 13, -36)).toBeCloseTo(6.5);
  });
});

describe("a branch's fold circle", () => {
  const parent = box(0, 0);

  it("sits on a level line out of its box, however far up or down the children go", () => {
    const up = sideways(parent, text(50 + 72 + 41, -300), true);
    const down = sideways(parent, text(50 + 72 + 41, 90), true);
    // Level from the box out past the circle and the +, then the bend.
    expect(up.startsWith(`M 50 0 L ${String(50 + FOLD_OUT)} 0 C `)).toBe(true);
    expect(down.startsWith(`M 50 0 L ${String(50 + FOLD_OUT)} 0 C `)).toBe(true);
  });

  it("stays on the underline along a row of headings", () => {
    const a = text(0, 0);
    const b = text(41 + 72 + 41, 0);
    expect(sideways(a, b, true)).toContain(`L ${String(41 + FOLD_OUT)} ${String(lineY(a))}`);
    expect(sideways(a, b, true).endsWith(`${String(41 + 72)} ${String(lineY(b))}`)).toBe(true);
  });

  it("leaves a line alone from a box with no circle, or with no room past it", () => {
    expect(sideways(parent, box(172, 40), false)).toBe("M 50 0 C 86 0, 86 40, 122 40");
    // 40 across: the level part takes 34, which leaves too little to bend in.
    expect(sideways(parent, box(140, 40), true)).toBe("M 50 0 C 70 0, 70 40, 90 40");
  });

  it("works on the left side", () => {
    const d = sideways(parent, text(-(50 + 72 + 41), 60), true);
    expect(d.startsWith(`M -50 0 L ${String(-50 - FOLD_OUT)} 0 C `)).toBe(true);
  });
});
