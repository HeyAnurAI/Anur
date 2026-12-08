import { describe, expect, it } from "vitest";
import { outlineRows, type OutlineHeading } from "./outline-fold.ts";

// Plan › Research › Patents › Haptics › Intuitive; Patents › Tracking; Plan › Next
const H: OutlineHeading[] = [
  { index: 0, depth: 1, key: "Plan" },
  { index: 1, depth: 2, key: "Research" },
  { index: 2, depth: 3, key: "Patents" },
  { index: 3, depth: 4, key: "Haptics" },
  { index: 4, depth: 5, key: "Intuitive" },
  { index: 5, depth: 4, key: "Tracking" },
  { index: 6, depth: 2, key: "Next" },
];
const shown = (folded: string[], current = 0) =>
  outlineRows(H, new Set(folded), current).map(
    (r) => `${r.key}${r.parent ? (r.folded ? " ▸" : " ▾") : ""}${r.current ? " *" : ""}`,
  );

describe("the Outline's folds", () => {
  it("gives an arrow only to headings with headings under them", () => {
    expect(shown([])).toEqual([
      "Plan ▾ *",
      "Research ▾",
      "Patents ▾",
      "Haptics ▾",
      "Intuitive",
      "Tracking",
      "Next",
    ]);
  });

  it("folds away every heading under a folded one, and only those", () => {
    expect(shown(["Patents"])).toEqual(["Plan ▾ *", "Research ▾", "Patents ▸", "Next"]);
    expect(shown(["Haptics"])).toEqual([
      "Plan ▾ *",
      "Research ▾",
      "Patents ▾",
      "Haptics ▸",
      "Tracking",
      "Next",
    ]);
  });

  it("marks the folded heading when the section in focus is hidden under it", () => {
    expect(shown(["Research"], 4)).toEqual(["Plan ▾", "Research ▸ *", "Next"]);
    // A fold inside a folded heading doesn't take the mark: the outer one shows.
    expect(shown(["Research", "Haptics"], 4)).toEqual(["Plan ▾", "Research ▸ *", "Next"]);
  });

  it("ignores a fold on a heading that no longer has headings under it", () => {
    expect(shown(["Intuitive"])).toContain("Intuitive");
    expect(shown(["Intuitive"])).toHaveLength(7);
  });
});
