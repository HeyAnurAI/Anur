import { describe, expect, it } from "vitest";
import { placesRenamed, titleAt, viewAgain } from "./map-place.ts";

describe("a map returned to", () => {
  it("puts the title back where it was on screen", () => {
    const view = { x: 120, y: -40, z: 0.82 };
    const title = { x: 300, y: 500 };
    const place = { z: view.z, title: titleAt(view, title) };
    const again = viewAgain(place, title);
    expect(again.x).toBeCloseTo(view.x);
    expect(again.y).toBeCloseTo(view.y);
  });

  it("holds it there when the layout has moved the title", () => {
    const place = { z: 0.75, title: { x: 640, y: 420 } };
    const moved = { x: -90, y: 1300 };
    const at = titleAt(viewAgain(place, moved), moved);
    expect(at.x).toBeCloseTo(640);
    expect(at.y).toBeCloseTo(420);
  });

  it("is found under its doc's new name, in each tab", () => {
    const places = new Map<string, unknown>([
      ["t1|a.md", 1],
      ["a.md", 2],
      ["t1|b/a.md", 3],
    ]);
    placesRenamed(places, "a.md", "1. a.md");
    expect(places.get("t1|1. a.md")).toBe(1);
    expect(places.get("1. a.md")).toBe(2);
    expect(places.size).toBe(5);
  });
});
