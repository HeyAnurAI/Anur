import { buildSectionTree } from "../sections/tree.ts";
import { describe, expect, it } from "vitest";
import { moveSibling, sameIn } from "./siblings.ts";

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

describe("finding a section the map knew in the page as it is now", () => {
  const tree = (t: string) => buildSectionTree(t, { fileName: "Plan.md" });
  const was = tree("# Plan\n\n## One\n");
  const now = tree("# Plan\n\n## Fresh\n\n## One\n\n## New section\n");

  it("follows a section past ones added before it", () => {
    const one = was.sections.findIndex((s) => s.path.at(-1) === "One");
    const at = sameIn(was, now, one);
    expect(at === null ? null : now.sections[at]?.path).toEqual(["Plan", "One"]);
  });

  it("with the old ranges, a section just above a new sibling would hold it", () => {
    // What the map saw before: One runs to the end, over the sibling added since.
    const one = was.sections.findIndex((s) => s.path.at(-1) === "One");
    const old = was.sections[one]?.subtreeRange;
    const text = "# Plan\n\n## One\n\n## New section\n";
    expect(text.slice(old?.from ?? 0)).toContain("## One");
    const fresh = tree(text);
    const at = sameIn(was, fresh, one);
    const s = at === null ? undefined : fresh.sections[at];
    expect(s && text.slice(s.subtreeRange.from, s.subtreeRange.to)).toBe("## One\n\n");
  });

  it("tells same-named sections apart by order, and is null for one that's gone", () => {
    const two = tree("# Plan\n\n## Notes\n\n## Notes\n");
    expect(sameIn(two, two, 2)).toBe(2);
    expect(sameIn(two, tree("# Plan\n\n## Notes\n"), 2)).toBeNull();
  });
});
