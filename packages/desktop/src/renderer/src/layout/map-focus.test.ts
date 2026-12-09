import { describe, expect, it } from "vitest";
import { FOCUS_MAX, FOCUS_MIN, flight, focusView, frameOf, zoomedView } from "./map-focus.ts";

const size = { w: 1200, h: 800 };
const box = (x: number, y: number, w = 160, h = 34) => ({ x, y, w, h });
/** Where a point of the map is on screen under a view. */
const on = (v: { x: number; y: number; z: number }, x: number, y: number) => ({
  x: x * v.z + v.x,
  y: y * v.z + v.y,
});

describe("where the map's camera goes", () => {
  it("puts the boxes in the middle, as far in as reads well", () => {
    const v = focusView([box(2000, 600)], size, { x: 0, y: 0, z: 0.5 });
    expect(v).not.toBeNull();
    if (!v) return;
    expect(on(v, 2000, 600)).toEqual({ x: 600, y: 400 });
    // One small box would fill the window: it stops at the furthest in.
    expect(v.z).toBe(FOCUS_MAX);
  });

  it("frames a box with what is under it, and never further out than a name reads", () => {
    const branch = [box(1000, 500), box(1300, 300), box(1300, 500), box(1300, 700)];
    const v = focusView(branch, size, { x: 0, y: 0, z: 1 }, true);
    const f = frameOf(branch);
    expect(v && f && Math.round(f.h * v.z)).toBe(400);
    // A branch too big to fit at a readable size: as far out as still reads, not further.
    const huge = [box(0, 0), box(4000, 3000)];
    expect(focusView(huge, size, { x: 0, y: 0, z: 1 })?.z).toBe(FOCUS_MIN);
  });

  it("doesn't move for boxes already in sight and readable, unless told to go", () => {
    const here = { x: 0, y: 0, z: 1 };
    expect(focusView([box(600, 400)], size, here)).toBeNull();
    expect(focusView([box(600, 400)], size, here, true)).not.toBeNull();
    // In sight but too small to read: it moves in.
    expect(focusView([box(1500, 1000)], size, { x: 0, y: 0, z: 0.4 })).not.toBeNull();
    // At the very edge: it moves.
    expect(focusView([box(1190, 400)], size, here)).not.toBeNull();
  });

  it("zooms a step in or out about the middle, within the map's range", () => {
    const v = { x: 100, y: 50, z: 1 };
    const inn = zoomedView(v, size, 1.3);
    expect(inn.z).toBeCloseTo(1.3);
    // The point at the middle stays there.
    const mid = { x: (600 - v.x) / v.z, y: (400 - v.y) / v.z };
    expect(on(inn, mid.x, mid.y).x).toBeCloseTo(600);
    expect(zoomedView({ ...v, z: 2.4 }, size, 1.3).z).toBe(2.5);
    expect(zoomedView({ ...v, z: 0.21 }, size, 1 / 1.3).z).toBe(0.2);
  });

  it("flies there, easing out on a long way and not on a short one", () => {
    const from = { x: 0, y: 0, z: 1 };
    const far = focusView([box(4000, 2000)], size, from, true);
    const near = focusView([box(700, 450)], size, from, true);
    if (!far || !near) throw new Error("no view");
    const long = flight(from, far, size);
    expect(long.at(0)).toEqual(from);
    expect(long.at(1).z).toBeCloseTo(far.z);
    expect(long.at(1).x).toBeCloseTo(far.x);
    // Out in the middle: further out than either end.
    expect(long.at(0.5).z).toBeLessThan(Math.min(from.z, far.z));
    const short = flight(from, near, size);
    expect(short.at(0.5).z).toBeGreaterThan(Math.min(from.z, near.z) * 0.97);
    expect(short.ms).toBeLessThan(long.ms);
    expect(long.ms).toBeLessThanOrEqual(900);
  });
});
