import { buildSectionTree } from "@anur/core";
import { describe, expect, it } from "vitest";
import { mapMatches, stepHit } from "./map-find.ts";

const TEXT = `# Party

## Ugly sweater party

Worst jumper wins.

## Games

A sweater contest at 8:30.

## Food

Mince pies.
`;
const tree = buildSectionTree(TEXT, { fileName: "Party.md" });

describe("⌘F on the map", () => {
  it("finds sections by name, then by their own text, ignoring case", () => {
    const hits = mapMatches(tree, TEXT, "SWEATER");
    expect(hits.map((h) => [tree.sections[h.index]?.path.at(-1), h.kind])).toEqual([
      ["Ugly sweater party", "name"],
      ["Games", "text"],
    ]);
    expect(mapMatches(tree, TEXT, "reindeer")).toEqual([]);
    expect(mapMatches(tree, TEXT, "  ")).toEqual([]);
  });

  it("starts at the selected section, then steps round both ways", () => {
    const hits = mapMatches(tree, TEXT, "sweater");
    const games = hits[1]?.index ?? -1;
    expect(stepHit(hits, -1, "start", games)).toBe(1);
    expect(stepHit(hits, 1, 1, 0)).toBe(0);
    expect(stepHit(hits, 0, -1, 0)).toBe(1);
    expect(stepHit([], 0, 1, 0)).toBe(-1);
  });
});
