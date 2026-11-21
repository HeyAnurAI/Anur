import { buildSectionTree } from "@anur/core";
import { describe, expect, it } from "vitest";
import { moveSibling } from "./section-move.ts";

const DOC = `# Plan

Intro stays.

## Growth

More signups.

## Pricing

Free for 3.

### Paid

Open.

## Risks

- Splitwise
`;

/** The doc with child `move` of section `parent` moved to position `to`. */
function moved(text: string, move: number, to: number, parent = 0): string {
  const tree = buildSectionTree(text, { fileName: "Plan.md" });
  const kids = tree.sections[parent]?.children ?? [];
  const spans = kids.map((k) => tree.sections[k]?.subtreeRange ?? { from: 0, to: 0 });
  const edit = moveSibling(text, spans, move, to);
  return edit ? text.slice(0, edit.from) + edit.insert + text.slice(edit.to) : text;
}

const headings = (t: string) => [...t.matchAll(/^#+ (.+)$/gm)].map((m) => m[1]);

describe("moving a section among its siblings", () => {
  it("moves the last up, keeping the title's text and every line", () => {
    const out = moved(DOC, 2, 1);
    expect(headings(out)).toEqual(["Plan", "Growth", "Risks", "Pricing", "Paid"]);
    expect(out.startsWith("# Plan\n\nIntro stays.\n\n## Growth")).toBe(true);
    expect(out.split("\n").sort()).toEqual(DOC.split("\n").sort());
    expect(out).toContain("## Risks\n\n- Splitwise\n\n## Pricing");
    expect(out.endsWith("### Paid\n\nOpen.\n")).toBe(true);
  });

  it("carries its subsections with it", () => {
    const out = moved(DOC, 1, 0);
    expect(headings(out)).toEqual(["Plan", "Pricing", "Paid", "Growth", "Risks"]);
  });

  it("moves the first to the end, and back again to the same text", () => {
    const out = moved(DOC, 0, 2);
    expect(headings(out)).toEqual(["Plan", "Pricing", "Paid", "Risks", "Growth"]);
    expect(moved(out, 2, 0)).toBe(DOC);
  });

  it("works when the file ends without a line break", () => {
    const text = DOC.trimEnd();
    const out = moved(text, 2, 0);
    expect(headings(out)).toEqual(["Plan", "Risks", "Growth", "Pricing", "Paid"]);
    expect(out).toContain("- Splitwise\n\n## Growth");
    expect(out.endsWith("Open.")).toBe(true);
  });

  it("moves subsections within their parent only", () => {
    const text = DOC.replace(
      "### Paid\n\nOpen.\n",
      "### Paid\n\nOpen.\n\n### Free\n\nThree people.\n",
    );
    const tree = buildSectionTree(text, { fileName: "Plan.md" });
    const pricing = tree.sections.findIndex((s) => s.path.at(-1) === "Pricing");
    const out = moved(text, 1, 0, pricing);
    expect(headings(out)).toEqual(["Plan", "Growth", "Pricing", "Free", "Paid", "Risks"]);
    expect(out).toContain("Three people.\n\n### Paid\n\nOpen.\n\n## Risks");
  });

  it("changes nothing for the same place or one out of range", () => {
    const tree = buildSectionTree(DOC, { fileName: "Plan.md" });
    const spans = (tree.sections[0]?.children ?? []).map(
      (k) => tree.sections[k]?.subtreeRange ?? { from: 0, to: 0 },
    );
    expect(moveSibling(DOC, spans, 1, 1)).toBeNull();
    expect(moveSibling(DOC, spans, 0, 3)).toBeNull();
  });
});
