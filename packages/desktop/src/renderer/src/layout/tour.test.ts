import { describe, expect, it } from "vitest";
import { TOUR, bubbleAt, inSight, partInSight, type Rect } from "./tour.ts";

const bubble = { width: 300, height: 150 };
const apart = (a: Rect, b: Rect) =>
  a.left + a.width <= b.left ||
  b.left + b.width <= a.left ||
  a.top + a.height <= b.top ||
  b.top + b.height <= a.top;

describe("the tour", () => {
  it("is three short tips, and never calls a pick a decision", () => {
    expect(TOUR).toHaveLength(3);
    for (const s of TOUR) {
      expect(s.title.length).toBeLessThan(40);
      expect(s.text.split(/[.:] /).length).toBeLessThanOrEqual(2);
      expect(`${s.title} ${s.text}`).not.toMatch(/decid|decision/i);
    }
  });

  it("suits any exercise: no talk of notes", () => {
    for (const s of TOUR) expect(`${s.text} ${s.otherwise?.text ?? ""}`).not.toMatch(/\bnotes?\b/i);
  });

  it("never covers what it points at, in the smallest window", () => {
    const win = { width: 900, height: 600 };
    const targets: [number, Rect][] = [
      [0, { left: 330, top: 260, width: 180, height: 60 }],
      [0, { left: 60, top: 50, width: 180, height: 60 }],
      [1, { left: 615, top: 440, width: 267, height: 122 }],
      [2, { left: 690, top: 6, width: 120, height: 32 }],
    ];
    for (const [step, target] of targets) {
      const at = { ...bubbleAt(target, TOUR[step]?.sides ?? [], bubble, win), ...bubble };
      expect(apart(at, target)).toBe(true);
      expect(inSight(at, { left: 0, top: 0, ...win })).toBe(true);
    }
  });

  it("takes the side that covers no other box", () => {
    const target = { left: 600, top: 400, width: 180, height: 60 };
    const other = { left: 600, top: 300, width: 180, height: 60 };
    const win = { width: 1440, height: 900 };
    const at = { ...bubbleAt(target, ["above", "below"], bubble, win, [other]), ...bubble };
    expect(at.top).toBeGreaterThan(target.top);
    expect(apart(at, other)).toBe(true);
  });

  it("slides off the map's buttons rather than sit on Fit", () => {
    const composer = { left: 605, top: 450, width: 280, height: 90 };
    const fit = { left: 445, top: 515, width: 50, height: 32 };
    const useRow = { left: 605, top: 300, width: 280, height: 130 };
    const win = { width: 900, height: 600 };
    const around = [composer, fit, useRow];
    const at = { ...bubbleAt(composer, ["left", "above"], bubble, win, around), ...bubble };
    expect(apart(at, fit)).toBe(true);
    expect(apart(at, composer)).toBe(true);
    expect(apart(at, useRow)).toBe(true);
  });

  it("rings the part in sight of a target the frame cuts off", () => {
    const frame = { left: 48, top: 88, width: 552, height: 480 };
    expect(partInSight({ left: 540, top: 100, width: 200, height: 60 }, frame)).toEqual({
      left: 540,
      top: 100,
      width: 60,
      height: 60,
    });
    expect(partInSight({ left: 590, top: 100, width: 200, height: 60 }, frame)).toBeNull();
  });

  it("knows a target that is only partly in sight", () => {
    const frame = { left: 48, top: 88, width: 500, height: 400 };
    expect(inSight({ left: 60, top: 100, width: 100, height: 50 }, frame)).toBe(true);
    expect(inSight({ left: 500, top: 100, width: 100, height: 50 }, frame)).toBe(false);
  });
});
