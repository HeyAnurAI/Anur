import { describe, expect, it } from "vitest";
import { curveY, foldY, lineY, LINE_W, type Shape } from "./map-lines.ts";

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
  const out = 50 + 34;

  it("sits on the line to its one child", () => {
    const child = text(50 + 72 + 41, 0);
    expect(foldY(parent, 1, [child], out)).toBeCloseTo(curveY(50, 0, 50 + 72, lineY(child), out));
    expect(foldY(parent, 1, [child], out)).toBeGreaterThan(5);
  });

  it("stays on the underline along a row of headings", () => {
    const a = text(0, 0);
    const b = text(41 + 72 + 41, 0);
    expect(foldY(a, 1, [b], 41 + 34)).toBeCloseTo(lineY(a));
  });

  it("sits in the middle of the lines to several", () => {
    const kids = [box(172, -40), box(172, 0), box(172, 40)];
    expect(foldY(parent, 1, kids, out)).toBeCloseTo(0);
  });

  it("sits where the lines would leave when folded, or when nothing is beside it", () => {
    expect(foldY(parent, 1, [], out)).toBe(0);
    expect(foldY(parent, 1, [box(0, 80)], out)).toBe(0);
    expect(foldY(parent, 1, [box(-172, 0)], out)).toBe(0);
  });

  it("works on the left side", () => {
    const child = text(-(50 + 72 + 41), 0);
    expect(foldY(parent, -1, [child], -out)).toBeCloseTo(foldY(parent, 1, [text(163, 0)], out));
  });
});
