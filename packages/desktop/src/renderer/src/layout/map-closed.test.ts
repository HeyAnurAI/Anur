import { buildSectionTree } from "@anur/core";
import { describe, expect, it } from "vitest";
import { type MapInput, closedChip, mapBoxes } from "./map-boxes.ts";

const PLAN = `# Plan

## Research

### Interview users

### Run the survey

## Build

### Write the run sheet

### Set up the repo

## Pricing

### Check the tax rules

## Notes
`;
const tree = buildSectionTree(PLAN, { fileName: "Plan.md" });
const idOf = (index: number) => `s${String(index)}`;
const id = (name: string) => idOf(tree.sections.findIndex((s) => s.path.at(-1) === name));
const marks = {
  [id("Interview users")]: { status: "done" },
  [id("Run the survey")]: { status: "cancelled" },
  [id("Write the run sheet")]: { status: "pending" },
  [id("Set up the repo")]: { status: "done" },
  [id("Pricing")]: { status: "done" },
  [id("Check the tax rules")]: { status: "pending" },
} as const;
const lay = (over: Partial<MapInput> = {}) =>
  mapBoxes({
    tree,
    threads: [],
    previews: [],
    idOf,
    docs: [],
    docPath: "Plan.md",
    links: false,
    unfolded: new Set(),
    writable: true,
    docText: () => PLAN,
    sidesKept: new Map(),
    moved: {},
    drag: null,
    keepSides: () => undefined,
    marks,
    ...over,
  });
const names = (over: Partial<MapInput> = {}) => lay(over).map((b) => b.heading);

describe("View's Hide for done and cancelled", () => {
  it("draws every box while it is off", () => {
    const all = names();
    expect(all).toContain("Set up the repo");
    expect(all.some((n) => n.endsWith("hidden"))).toBe(false);
  });

  it("takes closed branches off the map and leaves a chip on each parent", () => {
    const shown = names({ hideClosed: true });
    // A plain section whose every heading is closed goes with them.
    expect(shown).not.toContain("Research");
    expect(shown).not.toContain("Interview users");
    expect(shown).not.toContain("Set up the repo");
    expect(shown.filter((n) => n === "3 hidden")).toHaveLength(1);
    expect(shown.filter((n) => n === "1 hidden")).toHaveLength(1);
  });

  it("keeps a done box with an open task under it, and plain sections", () => {
    const shown = names({ hideClosed: true });
    expect(shown).toContain("Pricing");
    expect(shown).toContain("Check the tax rules");
    expect(shown).toContain("Write the run sheet");
    expect(shown).toContain("Notes");
  });

  it("shows a parent's closed boxes again once its chip is opened", () => {
    const shown = names({ hideClosed: true, unfolded: new Set([closedChip(id("Build"))]) });
    expect(shown).toContain("Set up the repo");
    expect(shown).toContain("Hide 1");
    expect(shown).not.toContain("Research");
  });

  it("keeps a box closed just now for a beat, fading", () => {
    const shown = names({ hideClosed: true, closedKept: new Set([id("Set up the repo")]) });
    expect(shown).toContain("Set up the repo");
    expect(shown).not.toContain("1 hidden");
    const box = lay({ hideClosed: true, closedKept: new Set([id("Set up the repo")]) }).find(
      (b) => b.heading === "Set up the repo",
    );
    expect(box?.leaving).toBe(true);
  });

  it("brings a hidden task back at once when it is marked open again", () => {
    const shown = names({
      hideClosed: true,
      marks: { ...marks, [id("Set up the repo")]: { status: "pending" } },
    });
    expect(shown).toContain("Set up the repo");
    expect(shown).not.toContain("1 hidden");
  });

  it("doesn't fade a box closed just now while its parent's chip is open", () => {
    const box = lay({
      hideClosed: true,
      closedKept: new Set([id("Set up the repo")]),
      unfolded: new Set([closedChip(id("Build"))]),
    }).find((b) => b.heading === "Set up the repo");
    expect(box?.leaving).toBeFalsy();
  });
});
