import { buildSectionTree } from "../sections/tree.ts";
import { describe, expect, it } from "vitest";
import { type Edit, branchText, moveUnder, pasteUnder } from "./branch.ts";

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

  it("refuses the title and a box into itself", () => {
    const t = tree(DOC);
    expect(moveUnder(DOC, t, 0, at(DOC, "Risks"))).toEqual({
      refused: "The title stays where it is",
    });
    expect(moveUnder(DOC, t, at(DOC, "Growth"), at(DOC, "Ads"))).toEqual({
      refused: "A box can't go inside itself",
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

  it("keeps text before the first heading under it", () => {
    const r = pasteUnder(DOC, tree(DOC), 0, "Intro line\n\n# Big\n\n## Small\n");
    if ("refused" in r) throw new Error(r.refused);
    const out = apply(DOC, r);
    expect(outline(out).slice(-2)).toEqual(["## Big", "### Small"]);
    expect(out).toContain("## Big\n\nIntro line");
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

/** Each section as the map draws it: its level, then its name. */
const levels = (t: string) =>
  tree(t)
    .sections.slice(1)
    .map((s) => `${String(s.level)} ${s.path.at(-1) ?? ""}`);
const SIX = "# T\n\n## A\n\n### B\n\n#### C\n\n##### D\n\n###### E\n";

describe("past the sixth level, where a section is a bullet", () => {
  const deep = `${SIX}\n- Seven\n  - Eight\n- Other\n\n## X\n\nText of X.\n\n### Y\n`;

  it("moves headings under a level-six section as bullets, their text behind the mark", () => {
    const out = move(deep, "X", "E");
    expect(levels(out).slice(4)).toEqual(["6 E", "7 Seven", "8 Eight", "7 Other", "7 X", "8 Y"]);
    expect(out).toContain("- Other\n- X\n\n  Text of X.\n\n  - Y\n");
    expect(out).not.toContain("## X");
  });

  it("moves a bullet out to where there are headings as headings", () => {
    const out = move(deep, "Seven", "A");
    expect(levels(out)).toEqual([
      "2 A",
      "3 B",
      "4 C",
      "5 D",
      "6 E",
      "7 Other",
      "3 Seven",
      "4 Eight",
      "2 X",
      "3 Y",
    ]);
    expect(out).toContain("### Seven\n\n#### Eight\n");
  });

  it("keeps each box's marks when its branch turns into bullets or back", () => {
    const marked = `${SIX}\n## Week 48 ✅\n\n### GTM ✅ @duy 🔺\n\n#### Logos ✅ 📅 2026-12-01\n`;
    const down = move(marked, "Week 48", "E");
    expect(down).toContain("- Week 48 ✅\n  - GTM ✅ @duy 🔺\n    - Logos ✅ 📅 2026-12-01\n");
    const up = move(down, "Week 48", "A");
    expect(up).toContain("### Week 48 ✅\n\n#### GTM ✅ @duy 🔺\n\n##### Logos ✅ 📅 2026-12-01\n");
  });

  it("moves a bullet under another bullet, set in behind it", () => {
    const out = move(deep, "Other", "Eight");
    expect(out).toContain("- Seven\n  - Eight\n    - Other\n\n## X");
    expect(levels(out).slice(5, 8)).toEqual(["7 Seven", "8 Eight", "9 Other"]);
  });

  it("moves a bullet before or after a sibling it was dropped by", () => {
    const t = tree(deep);
    const r = moveUnder(deep, t, at(deep, "Other"), at(deep, "E"), {
      before: at(deep, "Seven"),
      after: null,
    });
    if ("refused" in r) throw new Error(r.refused);
    expect(apply(deep, r)).toContain("###### E\n\n- Other\n- Seven\n  - Eight\n\n## X");
  });

  it("keeps a level-six heading's bullets as sections when it moves up a level", () => {
    const out = move(deep, "E", "B");
    expect(levels(out)).toEqual([
      "2 A",
      "3 B",
      "4 C",
      "5 D",
      "4 E",
      "5 Seven",
      "6 Eight",
      "5 Other",
      "2 X",
      "3 Y",
    ]);
  });

  it("copies a bullet as a list of its own, and pastes it back as boxes", () => {
    const md = branchText(deep, tree(deep), at(deep, "Seven"));
    expect(md).toBe("- Seven\n  - Eight\n");
    const under = pasteUnder(deep, tree(deep), at(deep, "Other"), md);
    if ("refused" in under) throw new Error(under.refused);
    expect(apply(deep, under)).toContain("- Other\n  - Seven\n    - Eight\n");
    const up = pasteUnder(deep, tree(deep), at(deep, "X"), md);
    if ("refused" in up) throw new Error(up.refused);
    expect(levels(apply(deep, up)).slice(-3)).toEqual(["3 Y", "3 Seven", "4 Eight"]);
  });

  it("pastes headings under a level-six section as bullets", () => {
    const r = pasteUnder(SIX, tree(SIX), at(SIX, "E"), "Lead.\n\n## X\n\n### Y\n");
    if ("refused" in r) throw new Error(r.refused);
    const out = apply(SIX, r);
    expect(levels(out).slice(-3)).toEqual(["6 E", "7 X", "8 Y"]);
    expect(out).toContain("- X\n\n  Lead.\n\n  - Y\n");
  });

  it("pastes plain text under a bullet as a bullet", () => {
    const r = pasteUnder(deep, tree(deep), at(deep, "Eight"), "A thought\nand more");
    if ("refused" in r) throw new Error(r.refused);
    expect(apply(deep, r)).toContain("  - Eight\n    - A thought\n\n      and more\n- Other");
  });
});

describe("moving bullets at the end of a file with no last line break", () => {
  it("keeps each bullet on its own line", () => {
    const t = `${SIX}\n- P\n- s`;
    expect(move(t, "s", "P")).toBe(`${SIX}\n- P\n  - s\n`);
    const k = `${SIX}\n- P\n  - k\n- s`;
    expect(move(k, "s", "P")).toBe(`${SIX}\n- P\n  - k\n  - s\n`);
  });
});

describe("moving and pasting a branch with text after or between its lists", () => {
  const words = (t: string) => (t.match(/[A-Za-z]+/g) ?? []).sort();
  const doc = `${SIX}\nIntro.\n\n- a\n  - b\n\n  More of a.\n\nBetween.\n\n- [ ] c\n\nTrailing.\n\n##### Dtwo\n\n## Next\n`;

  it("loses no word, whichever way the branch goes", () => {
    for (const [name, to] of [
      ["E", "Dtwo"],
      ["E", "Next"],
      ["a", "c"],
      ["a", "Next"],
      ["Next", "c"],
      ["c", "b"],
    ] as const)
      expect(words(move(doc, name, to))).toEqual(words(doc));
  });

  it("keeps a task's checkbox when it moves under another bullet", () => {
    expect(move(doc, "c", "b")).toContain("  - b\n    - [ ] c\n");
  });

  it("pastes every word of a list with text inside it", () => {
    const md = "- one\n\n  body of one\n\n  - two\n\n  after two\n- three\n";
    for (const parent of ["c", "Next"]) {
      const r = pasteUnder(doc, tree(doc), at(doc, parent), md);
      if ("refused" in r) throw new Error(r.refused);
      expect(words(apply(doc, r))).toEqual(words(doc + md));
    }
    const headed = "###### X\n\n- one\n- two\n\nafter\n";
    const r = pasteUnder(doc, tree(doc), at(doc, "Next"), headed);
    if ("refused" in r) throw new Error(r.refused);
    expect(words(apply(doc, r))).toEqual(words(doc + headed));
  });
});
