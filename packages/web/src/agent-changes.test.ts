import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { changesFor, findBox } from "./agent-changes.ts";
import { buildSectionTree } from "@anur/core";
import type { MapChange } from "@anur/helper/protocol";

const MAP = "# Trip\n\n## Where\n\nSomewhere warm.\n\n### Lisbon\n\n## When\n";

function after(changes: MapChange[], text = MAP) {
  const r = changesFor(text, changes);
  if ("refused" in r) return r.refused;
  const landed = EditorState.create({ doc: text })
    .update({ changes: r.changes })
    .state.doc.toString();
  expect(landed).toBe(r.text);
  return landed;
}

describe("the agent's changes", () => {
  it("lands several as one edit, a later one under an earlier", () => {
    const text = after([
      { op: "add", parent: ["Trip"], name: "Budget", text: "About €2,000." },
      { op: "add", parent: ["Trip", "Budget"], name: "Flights" },
    ]);
    expect(text).toContain("## Budget\n\nAbout €2,000.\n\n### Flights");
    expect(text.startsWith(MAP.trimEnd())).toBe(true);
  });

  it("names a new map, and still finds it by the old title", () => {
    const text = after(
      [
        { op: "rename", box: ["New map"], name: "Lisbon trip" },
        { op: "add", parent: ["New map"], name: "When" },
        { op: "add", parent: ["Lisbon trip"], name: "Where" },
      ],
      "# New map\n",
    );
    expect(text).toMatch(/^# Lisbon trip\n+## When\n+## Where/);
  });

  it("writes a box's own text and leaves the boxes under it", () => {
    expect(after([{ op: "write", box: ["Trip", "Where"], text: "Portugal." }])).toBe(
      "# Trip\n\n## Where\n\nPortugal.\n\n### Lisbon\n\n## When\n",
    );
  });

  it("writes into a box with no text", () => {
    expect(after([{ op: "write", box: ["Trip", "When"], text: "May." }])).toContain(
      "## When\n\nMay.",
    );
  });

  it("moves a box with what's under it", () => {
    const text = after([{ op: "move", box: ["Trip", "Where"], parent: ["Trip", "When"] }]);
    expect(text).toMatch(/## When\n+### Where\n+Somewhere warm\.\n+#### Lisbon/);
  });

  it("deletes a box with what's under it", () => {
    expect(after([{ op: "delete", box: ["Trip", "Where"] }])).not.toContain("Lisbon");
  });

  it("changes nothing when one change can't land", () => {
    const said = after([
      { op: "add", parent: ["Trip"], name: "Budget" },
      { op: "delete", box: ["Trip", "Nowhere"] },
    ]);
    expect(said).toMatch(/^Change 2: There's no box .*Nothing was changed\.$/);
  });

  it("refuses text that makes or swallows boxes", () => {
    expect(after([{ op: "write", box: ["Trip", "Where"], text: "## Sneaked in" }])).toMatch(
      /can't hold headings/,
    );
    expect(after([{ op: "write", box: ["Trip", "Where"], text: "```\nnever closed" }])).toMatch(
      /can't hold headings/,
    );
  });

  it("refuses to delete the middle box", () => {
    expect(after([{ op: "delete", box: ["Trip"] }])).toMatch(/middle box/);
  });

  it("won't guess between two boxes of one name", () => {
    const tree = buildSectionTree("# T\n\n## A\n\n## A\n", { fileName: "Map.md" });
    expect(findBox(tree, ["T", "A"])).toEqual({ refused: "More than one box is “T › A”." });
  });
});
