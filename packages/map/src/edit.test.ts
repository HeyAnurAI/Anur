import { describe, expect, it } from "vitest";
import { buildSectionTree } from "../../core/src/sections/tree.ts";
import {
  addSection,
  applyEdits,
  deleteSection,
  markSection,
  moveSection,
  renameSection,
  type Change,
} from "./edit.ts";

const NOTE = "# Plan\n\nIntro\n\n## A\n\na text\n\n### A1\n\n### A2\n\n## B\n\nb text\n\n## C\n";
const on = (text: string) => {
  const tree = buildSectionTree(text, { fileName: "Plan.md" });
  const at = (name: string) => tree.sections.findIndex((s) => s.path.at(-1) === name);
  return { e: { text, tree, fileName: "Plan.md" }, tree, at };
};
const names = (text: string) => on(text).tree.sections.map((s) => s.path.at(-1));
/** Each section after the change is the one it says it was. */
const follows = (before: string, c: Change, renamed: string[] = []) => {
  const old = names(before);
  names(c.text).forEach((n, i) => {
    const o = c.was[i];
    if (o === null || o === undefined || renamed.includes(n ?? "")) return;
    expect(old[o]).toBe(n);
  });
  expect(new Set(c.was).size).toBe(c.was.length);
};
const ok = (c: Change | { refused: string } | null): Change => {
  if (!c || "refused" in c) throw new Error("no change");
  return c;
};

describe("the map's edits", () => {
  it("adds under, after and before, and picks the new one", () => {
    const { e, at } = on(NOTE);
    const under = ok(addSection(e, at("A")));
    expect(names(under.text)).toEqual(["Plan", "A", "A1", "A2", "New section", "B", "C"]);
    expect(names(under.text)[under.pick]).toBe("New section");
    follows(NOTE, under);
    const after = ok(addSection(e, 0, { sibling: at("A"), before: false }));
    expect(names(after.text)).toEqual(["Plan", "A", "A1", "A2", "New section", "B", "C"]);
    expect(on(after.text).tree.sections[after.pick]?.level).toBe(2);
    follows(NOTE, after);
    const before = ok(addSection(e, 0, { sibling: at("A"), before: true }));
    expect(names(before.text)).toEqual(["Plan", "New section", "A", "A1", "A2", "B", "C"]);
    expect(before.pick).toBe(1);
    follows(NOTE, before);
  });

  it("renames only the words, keeping marks and text", () => {
    const { e, at } = on(NOTE.replace("## B", "## B ✅ @duy"));
    const c = ok(renameSection(e, at("B"), "Bee"));
    expect(c.text).toBe(NOTE.replace("## B", "## Bee ✅ @duy"));
    expect(renameSection(e, at("B"), "  ")).toBeNull();
    expect(renameSection(e, at("B"), "B")).toBeNull();
  });

  it("deletes a section with all under it, and picks the one above", () => {
    const { e, at } = on(NOTE);
    const c = ok(deleteSection(e, at("A")));
    expect(c.text).toBe("# Plan\n\nIntro\n\n## B\n\nb text\n\n## C\n");
    expect(c.pick).toBe(0);
    follows(NOTE, c);
    expect(deleteSection(e, 0)).toBeNull();
  });

  it("moves among siblings and under another, with all under it, and knows each one after", () => {
    const { e, at } = on(NOTE);
    const last = ok(moveSection(e, at("A"), 0, { before: null, after: at("C") }));
    expect(names(last.text)).toEqual(["Plan", "B", "C", "A", "A1", "A2"]);
    follows(NOTE, last);
    const under = ok(moveSection(e, at("A"), at("B"), null));
    expect(names(under.text)).toEqual(["Plan", "B", "A", "A1", "A2", "C"]);
    expect(under.text).toContain("#### A1");
    expect(names(under.text)[under.pick]).toBe("A");
    follows(NOTE, under);
    const between = ok(moveSection(e, at("C"), at("A"), { before: at("A2"), after: null }));
    expect(names(between.text)).toEqual(["Plan", "A", "A1", "C", "A2", "B"]);
    follows(NOTE, between);
    expect(moveSection(e, at("A"), at("A1"), null)).toEqual({
      refused: "A box can't go inside itself",
    });
  });

  it("sets and clears a mark in the heading", () => {
    const { e, at } = on(NOTE);
    const c = ok(markSection(e, at("B"), { status: "done", priority: "high" }));
    expect(c.text).toBe(NOTE.replace("## B", "## B ✅ ⏫"));
    const next = on(c.text);
    expect(ok(markSection(next.e, next.at("B"), { status: null, priority: null })).text).toBe(NOTE);
  });

  it("leaves a note's properties at the top, and its text whole, whatever is done", () => {
    const text = `---\ntags: [a]\n---\nIntro\n\n## A\n\n\`\`\`\n# not a heading\n\`\`\`\n\n## B\n`;
    const { e, at } = on(text);
    for (const c of [
      ok(renameSection(e, 0, "Title")),
      ok(addSection(e, 0)),
      ok(addSection(e, at("A"))),
      ok(moveSection(e, at("B"), 0, { before: at("A"), after: null })),
      ok(moveSection(e, at("A"), at("B"), null)),
      ok(markSection(e, at("A"), { status: "done" })),
    ]) {
      expect(c.text.startsWith("---\ntags: [a]\n---\n")).toBe(true);
      expect(c.text).toContain("```\n# not a heading\n```");
      expect(c.text).toContain("Intro");
      expect(applyEdits(text, c.edits)).toBe(c.text);
    }
  });
});
