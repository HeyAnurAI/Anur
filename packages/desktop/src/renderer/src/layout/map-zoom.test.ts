import { describe, expect, it } from "vitest";
import { zoomAfter } from "./map-zoom.ts";

describe("zoomAfter", () => {
  it("goes ten points for one notch of the wheel with ⌘, in or out", () => {
    expect(zoomAfter(0.7, -4, false)).toBe(0.8);
    expect(zoomAfter(0.7, 4, false)).toBe(0.6);
  });

  it("goes the same ten points however fast the wheel was spun", () => {
    expect(zoomAfter(1, -40, false)).toBe(1.1);
    expect(zoomAfter(1, -480, false)).toBe(1.1);
    expect(zoomAfter(1, 480, false)).toBe(0.9);
  });

  it("gives a trackpad sliding with ⌘ its share of a step", () => {
    expect(zoomAfter(1, -1, false)).toBe(1.025);
  });

  it("follows the fingers on a pinch", () => {
    expect(zoomAfter(1, -10, true)).toBeCloseTo(Math.exp(0.1), 6);
    expect(zoomAfter(1, 10, true)).toBeCloseTo(Math.exp(-0.1), 6);
  });

  it("stays between 20% and 250%", () => {
    expect(zoomAfter(0.25, 40, false)).toBe(0.2);
    expect(zoomAfter(2.45, -40, false)).toBe(2.5);
    expect(zoomAfter(0.2, 500, true)).toBe(0.2);
    expect(zoomAfter(2.5, -500, true)).toBe(2.5);
  });
});
