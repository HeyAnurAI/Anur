import { describe, expect, it } from "vitest";
import { onCanvas } from "./map-canvas.ts";

/** An element whose nearest match for a selector is the bar it's in, if any. */
const inside = (bar: string | null) =>
  ({
    closest: (sel: string) => (bar && sel.split(",").some((s) => s.trim() === bar) ? {} : null),
  }) as unknown as Element;

describe("onCanvas", () => {
  const map = {} as EventTarget;

  it("is the map itself", () => {
    expect(onCanvas(map, map)).toBe(true);
  });

  it("takes the keys bar and the legend, and what's in them, as the canvas", () => {
    expect(onCanvas(inside(".map-keys"), map)).toBe(true);
    expect(onCanvas(inside(".map-legend"), map)).toBe(true);
  });

  it("leaves a box, or anything else on the map, to its own menu", () => {
    expect(onCanvas(inside(null), map)).toBe(false);
    expect(onCanvas(null, map)).toBe(false);
  });
});
