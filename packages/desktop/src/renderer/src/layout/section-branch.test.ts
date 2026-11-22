import { buildSectionTree } from "@anur/core";
import { describe, expect, it } from "vitest";
import { type Edit, branchText, moveUnder, pasteUnder } from "./section-branch.ts";

const DOC = `# Plan

## Growth

Grow it.

### Referrals

Ask friends.

\`\`\`
# not a heading
\`\`\`

### Ads

## Pricing

### Free

## Risks
`;

const tree = (t: string) => buildSectionTree(t, { fileName: "Plan.md" });
const at = (t: string, name: string) => tree(t).sections.findIndex((s) => s.path.at(-1) === name);
const apply = (t: string, edits: Edit | Edit[]) => {
  const list = (Array.isArray(edits) ? edits : [edits]).sort((a, b) => b.from - a.from);
  let out = t;
  for (const e of list) out = out.slice(0, e.from) + e.insert + out.slice(e.to);
  return out;
};
const outline = (t: string) =>
  tree(t)
    .sections.filter((s) => s.headingRange)
    .map((s) => `${"#".repeat(s.level)} ${s.path.at(-1) ?? ""}`);
const move = (t: string, name: string, to: string) => {
  const r = moveUnder(t, tree(t), at(t, name), at(t, to));
  if ("refused" in r) throw new Error(r.refused);
  return apply(t, r);
};

describe("moving a branch to another parent", () => {
  it("takes everything under it, its headings shifted to fit there", () => {
    const out = move(DOC, "Growth", "Pricing");
    expect(outline(out)).toEqual([
      "# Plan",
      "## Pricing",
      "### Free",
      "### Growth",
      "#### Referrals",
      "#### Ads",
      "## Risks",
    ]);
    expect(out).toContain("Ask friends.");
    expect(out).toContain("# not a heading");
  });

  it("goes up a level too, and keeps every line", () => {
    const out = move(DOC, "Referrals", "Risks");
    expect(outline(out)).toEqual([
      "# Plan",
      "## Growth",
      "### Ads",
      "## Pricing",
      "### Free",
      "## Risks",
      "### Referrals",
    ]);
    const lines = (t: string) =>
      t.split("\n").filter((l) => l.trim() && !/^#{1,6} (Referrals|Ads)$/.test(l));
    expect(lines(out).sort()).toEqual(lines(DOC).sort());
    // Back under Growth: its last child, at its old level.
    expect(outline(move(out, "Referrals", "Growth"))).toEqual([
      "# Plan",
      "## Growth",
      "### Ads",
      "### Referrals",
      "## Pricing",
      "### Free",
      "## Risks",
    ]);
  });

  it("refuses the title, a box into itself, and past six levels", () => {
    const t = tree(DOC);
    expect(moveUnder(DOC, t, 0, at(DOC, "Risks"))).toEqual({
      refused: "The title stays where it is",
    });
    expect(moveUnder(DOC, t, at(DOC, "Growth"), at(DOC, "Ads"))).toEqual({
      refused: "A box can't go inside itself",
    });
    const deep = "# T\n\n## A\n\n### B\n\n#### C\n\n##### D\n\n###### E\n\n## X\n\n### Y\n";
    expect(moveUnder(deep, tree(deep), at(deep, "X"), at(deep, "E"))).toEqual({
      refused: "A map goes six levels deep at most",
    });
  });

  it("rewrites an underlined heading as # when it moves", () => {
    const t = "# Plan\n\nGrowth\n------\n\nText.\n\n## Risks\n";
    expect(outline(move(t, "Growth", "Risks"))).toEqual(["# Plan", "## Risks", "### Growth"]);
  });

  it("is one edit that leaves nothing behind when moved under its own parent's last", () => {
    expect(moveUnder(DOC, tree(DOC), at(DOC, "Risks"), 0)).toEqual([]);
  });
});

describe("copying and pasting a branch", () => {
  it("copies a section with what's under it, and pastes it under another at that level", () => {
    const md = branchText(DOC, tree(DOC), at(DOC, "Pricing"));
    expect(md).toBe("## Pricing\n\n### Free\n");
    const r = pasteUnder(DOC, tree(DOC), at(DOC, "Ads"), md);
    if ("refused" in r) throw new Error(r.refused);
    expect(outline(apply(DOC, r))).toContain("#### Pricing");
    expect(outline(apply(DOC, r))).toContain("##### Free");
  });

  it("pastes plain text as a box: its first line the name, the rest its text", () => {
    const r = pasteUnder(DOC, tree(DOC), at(DOC, "Risks"), "- Splitwise is free\nand well known");
    if ("refused" in r) throw new Error(r.refused);
    const out = apply(DOC, r);
    expect(outline(out).at(-1)).toBe("### Splitwise is free");
    expect(out.trimEnd().endsWith("and well known")).toBe(true);
  });

  it("keeps text before the first heading under it, and refuses pasting too deep", () => {
    const r = pasteUnder(DOC, tree(DOC), 0, "Intro line\n\n# Big\n\n## Small\n");
    if ("refused" in r) throw new Error(r.refused);
    const out = apply(DOC, r);
    expect(outline(out).slice(-2)).toEqual(["## Big", "### Small"]);
    expect(out).toContain("## Big\n\nIntro line");
    const deep = "# T\n\n## A\n\n### B\n\n#### C\n\n##### D\n\n###### E\n";
    expect(pasteUnder(deep, tree(deep), at(deep, "D"), "## X\n\n### Y\n")).toEqual({
      refused: "A map goes six levels deep at most",
    });
  });
});

describe("moving a branch between another parent's children (30.47)", () => {
  it("goes before or after the sibling it was dropped by", () => {
    const t = tree(DOC);
    const before = moveUnder(DOC, t, at(DOC, "Ads"), at(DOC, "Pricing"), {
      before: at(DOC, "Free"),
      after: null,
    });
    if ("refused" in before) throw new Error(before.refused);
    expect(outline(apply(DOC, before))).toEqual([
      "# Plan",
      "## Growth",
      "### Referrals",
      "## Pricing",
      "### Ads",
      "### Free",
      "## Risks",
    ]);
    const after = moveUnder(DOC, t, at(DOC, "Referrals"), 0, {
      before: null,
      after: at(DOC, "Growth"),
    });
    if ("refused" in after) throw new Error(after.refused);
    const out = apply(DOC, after);
    expect(outline(out)).toEqual([
      "# Plan",
      "## Growth",
      "### Ads",
      "## Referrals",
      "## Pricing",
      "### Free",
      "## Risks",
    ]);
    // Its text and the code block in it come along.
    expect(out).toContain("## Referrals\n\nAsk friends.\n\n```\n# not a heading\n```");
  });

  it("refuses a sibling that isn't the new parent's", () => {
    expect(
      moveUnder(DOC, tree(DOC), at(DOC, "Ads"), at(DOC, "Pricing"), {
        before: at(DOC, "Risks"),
        after: null,
      }),
    ).toEqual({ refused: "That box is gone" });
  });
});
