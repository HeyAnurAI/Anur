import { describe, expect, it } from "vitest";
import {
  bulletAppendEdit,
  bulletBlock,
  bulletBodyEdit,
  bulletInsertEdit,
  bulletRemoveEdit,
  bulletRenameEdit,
  bulletText,
  onlyBullets,
  renderBranch,
  sectionBody,
  type TextEdit,
} from "./bullets.ts";
import { formatPath, ownText, subtreeText } from "./section.ts";
import { buildSectionTree, isBullet } from "./tree.ts";

const tree = (t: string) => buildSectionTree(t, { fileName: "Plan.md" });
const at = (t: string, name: string) => tree(t).sections.findIndex((s) => s.path.at(-1) === name);
const node = (t: string, name: string) => {
  const s = tree(t).sections[at(t, name)];
  if (!s) throw new Error(name);
  return s;
};
const apply = (t: string, e: TextEdit | null) => {
  if (!e) throw new Error("no edit");
  return t.slice(0, e.from) + e.insert + t.slice(e.to);
};
/** Each section as the map draws it: its level, then its name. */
const outline = (t: string) =>
  tree(t)
    .sections.slice(1)
    .map((s) => `${String(s.level)} ${s.path.at(-1) ?? ""}`);

const SIX = "# T\n\n## A\n\n### B\n\n#### C\n\n##### D\n\n###### E\n";
const DEEP = `${SIX}
Text of E.

- Seven
  - Eight

    Text of Eight.
    - Nine
  - [ ] Task
- Other

After the list.

## Next
`;

describe("sections past the sixth heading level", () => {
  it("reads each bullet under a level-six heading as a section, a level deeper each time", () => {
    expect(outline(DEEP)).toEqual([
      "2 A",
      "3 B",
      "4 C",
      "5 D",
      "6 E",
      "7 Seven",
      "8 Eight",
      "9 Nine",
      "8 Task",
      "7 Other",
      "2 Next",
    ]);
    expect(formatPath(node(DEEP, "Nine").path)).toBe(
      "T > A > B > C > D > E > Seven > Eight > Nine",
    );
    expect(isBullet(node(DEEP, "Seven"))).toBe(true);
    expect(isBullet(node(DEEP, "E"))).toBe(false);
  });

  it("leaves a bullet under a shallower heading as that heading's text", () => {
    const t = "# T\n\n## A\n\n- not a box\n  - nor this\n";
    expect(outline(t)).toEqual(["2 A"]);
  });

  it("shares the text out as headings do: every character in one section's own text", () => {
    const t = tree(DEEP);
    expect(t.sections.map((s) => ownText(DEEP, s)).join("")).toBe(DEEP.slice(t.body.from));
    for (const s of t.sections) {
      const parts = [
        ownText(DEEP, s),
        ...s.children.map((c) => subtreeText(DEEP, t.sections[c] ?? s)),
      ];
      expect(parts.join("")).toBe(subtreeText(DEEP, s));
    }
  });

  it("names a bullet by its first line, without its mark or checkbox", () => {
    const t = `${SIX}\n* Star  name\n- [x] Done\n- - same line\n-\n`;
    expect(outline(t).slice(5)).toEqual(["7 Star name", "7 Done", "7 - same line", "7 "]);
  });
});

describe("a bullet's own text", () => {
  it("is read flush left, without its name or the bullets under it", () => {
    expect(sectionBody(DEEP, node(DEEP, "Eight"))).toBe("Text of Eight.");
    expect(sectionBody(DEEP, node(DEEP, "Seven"))).toBe("");
    expect(sectionBody(DEEP, node(DEEP, "E"))).toBe("Text of E.");
  });

  it("leaves out text after the list, which is in the last bullet's range", () => {
    expect(sectionBody(DEEP, node(DEEP, "Other"))).toBe("");
    expect(ownText(DEEP, node(DEEP, "Other"))).toContain("After the list.");
  });

  it("is written behind the bullet's mark, so it stays inside the bullet", () => {
    const out = apply(DEEP, bulletBodyEdit(DEEP, node(DEEP, "Seven"), "One.\n\nTwo."));
    expect(out).toContain("- Seven\n\n  One.\n\n  Two.\n  - Eight\n");
    expect(outline(out)).toEqual(outline(DEEP));
    expect(sectionBody(out, node(out, "Seven"))).toBe("One.\n\nTwo.");
    const cleared = apply(DEEP, bulletBodyEdit(DEEP, node(DEEP, "Eight"), ""));
    expect(cleared).toContain("  - Eight\n    - Nine\n");
  });

  it("is added to at its end", () => {
    const out = apply(DEEP, bulletAppendEdit(DEEP, node(DEEP, "Eight"), "More."));
    expect(sectionBody(out, node(out, "Eight"))).toBe("Text of Eight.\n\nMore.");
    expect(outline(out)).toEqual(outline(DEEP));
  });

  it("is no edit for a heading, which keeps its text flush", () => {
    expect(bulletBodyEdit(DEEP, node(DEEP, "E"), "x")).toBeNull();
  });
});

describe("adding a bullet", () => {
  it("starts a list under a level-six heading that has none", () => {
    const out = apply(SIX, bulletInsertEdit(SIX, tree(SIX), at(SIX, "E"), bulletBlock("Seven")));
    expect(out).toBe(`${SIX}\n- Seven\n`);
    expect(outline(out).at(-1)).toBe("7 Seven");
  });

  it("goes behind its parent's mark, a level deeper every time", () => {
    let t = SIX;
    let parent = "E";
    for (const name of ["Seven", "Eight", "Nine", "Ten"]) {
      t = apply(t, bulletInsertEdit(t, tree(t), at(t, parent), bulletBlock(name)));
      parent = name;
    }
    expect(t).toBe(`${SIX}\n- Seven\n  - Eight\n    - Nine\n      - Ten\n`);
    expect(outline(t).slice(-4)).toEqual(["7 Seven", "8 Eight", "9 Nine", "10 Ten"]);
  });

  it("goes after the last one under its parent, or by a named sibling", () => {
    const last = apply(DEEP, bulletInsertEdit(DEEP, tree(DEEP), at(DEEP, "Seven"), "- New"));
    expect(last).toContain("  - [ ] Task\n  - New\n- Other\n");
    const before = apply(
      DEEP,
      bulletInsertEdit(DEEP, tree(DEEP), at(DEEP, "E"), "- New", {
        before: at(DEEP, "Other"),
        after: null,
      }),
    );
    expect(before).toContain("  - [ ] Task\n- New\n- Other\n");
    const after = apply(
      DEEP,
      bulletInsertEdit(DEEP, tree(DEEP), at(DEEP, "E"), "- New", {
        before: null,
        after: at(DEEP, "Seven"),
      }),
    );
    expect(after).toContain("  - [ ] Task\n- New\n- Other\n");
  });

  it("goes before text after the list, and on a new line at the file's end", () => {
    const out = apply(DEEP, bulletInsertEdit(DEEP, tree(DEEP), at(DEEP, "E"), "- New"));
    expect(out).toContain("- Other\n- New\n\nAfter the list.");
    const open = `${SIX}\n- Seven`;
    expect(apply(open, bulletInsertEdit(open, tree(open), at(open, "E"), "- New"))).toBe(
      `${SIX}\n- Seven\n- New`,
    );
  });

  it("is refused under a heading that still has headings to give", () => {
    expect(bulletInsertEdit(SIX, tree(SIX), at(SIX, "D"), "- New")).toBeNull();
  });
});

describe("renaming and removing a bullet", () => {
  it("changes its words; its mark and checkbox stay", () => {
    expect(apply(DEEP, bulletRenameEdit(DEEP, node(DEEP, "Task"), "Ship it"))).toContain(
      "  - [ ] Ship it\n",
    );
    const bare = `${SIX}\n-\n`;
    expect(apply(bare, bulletRenameEdit(bare, node(bare, ""), "Named"))).toBe(`${SIX}\n- Named\n`);
  });

  it("goes with everything under it, and nothing after the list", () => {
    const out = apply(DEEP, bulletRemoveEdit(DEEP, node(DEEP, "Seven")));
    expect(outline(out).slice(5)).toEqual(["7 Other", "2 Next"]);
    const last = apply(DEEP, bulletRemoveEdit(DEEP, node(DEEP, "Other")));
    expect(last).toContain("  - [ ] Task\n\nAfter the list.");
  });

  it("takes the line break before it when it is the file's last line", () => {
    const t = `${SIX}\n- Seven\n- Eight`;
    expect(apply(t, bulletRemoveEdit(t, node(t, "Eight")))).toBe(`${SIX}\n- Seven`);
  });
});

describe("writing a branch out at another level", () => {
  it("copies a bullet flush left, with what is under it", () => {
    expect(bulletText(DEEP, node(DEEP, "Eight"))).toBe("- Eight\n\n  Text of Eight.\n  - Nine");
  });

  it("turns bullets into headings where there is a heading for the level", () => {
    const out = renderBranch(DEEP, tree(DEEP), at(DEEP, "Seven"), 5);
    expect(out).toBe("##### Seven\n\n###### Eight\n\nText of Eight.\n\n- Nine\n\n###### Task");
  });

  it("turns headings into bullets past the sixth level, their text behind the mark", () => {
    const t = "# T\n\n## Growth\n\nGrow it.\n\n### Ads\n\nBuy some.\n";
    expect(renderBranch(t, tree(t), at(t, "Growth"), 7)).toBe(
      "- Growth\n\n  Grow it.\n\n  - Ads\n\n    Buy some.",
    );
  });

  it("skips no level on the way to bullets, so each stays a section", () => {
    const t = "# T\n\n## A\n\n#### Skipped\n\n- text, not a box\n";
    expect(renderBranch(t, tree(t), at(t, "A"), 5)).toBe(
      "##### A\n\n###### Skipped\n\n- text, not a box",
    );
  });
});

describe("pasted text", () => {
  it("is bullets and nothing else, or it is not", () => {
    expect(onlyBullets("- a\n  - b\n- c")).toBe(true);
    expect(onlyBullets("- a\n\ntext")).toBe(false);
    expect(onlyBullets("text")).toBe(false);
    expect(onlyBullets("")).toBe(false);
  });
});
