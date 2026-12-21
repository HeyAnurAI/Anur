import { buildSectionTree } from "@anur/core";
import { EditorState, type TransactionSpec } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { addBox, asTyped, deleteBox, moveBox, renameBox, type EditTarget } from "./map-edits.ts";

/** The map's edits past the sixth level, where a section is a bullet. */
const FILE = "Plan.md";
const SIX = "# T\n\n## A\n\n### B\n\n#### C\n\n##### D\n\n###### E\n";

function page(doc: string) {
  let state = EditorState.create({ doc });
  const v: EditTarget = {
    get state() {
      return state;
    },
    dispatch(spec: TransactionSpec) {
      state = state.update(spec).state;
    },
  };
  const text = () => state.doc.toString();
  const tree = () => buildSectionTree(text(), { fileName: FILE });
  const at = (name: string) => tree().sections.findIndex((s) => s.path.at(-1) === name);
  const fresh = () => asTyped(v, tree(), FILE);
  return { text, tree, at, fresh };
}
const levels = (p: ReturnType<typeof page>) =>
  p
    .tree()
    .sections.slice(1)
    .map((s) => `${String(s.level)} ${s.path.at(-1) ?? ""}`);

describe("the map past the sixth level", () => {
  it("adds a box under a level-six one, and under that, as deep as Tab is pressed", () => {
    const p = page(SIX);
    let parent = "E";
    for (const name of ["New section", "Deeper", "Deepest"]) {
      expect(addBox(p.fresh(), p.at(parent), name)?.at(-1)).toBe(name);
      parent = name;
    }
    expect(p.text()).toBe(`${SIX}\n- New section\n  - Deeper\n    - Deepest\n`);
    expect(levels(p).slice(-3)).toEqual(["7 New section", "8 Deeper", "9 Deepest"]);
  });

  it("adds a box beside a bullet, after it or before it", () => {
    const p = page(`${SIX}\n- One\n  - Under\n- Two\n`);
    addBox(p.fresh(), p.at("E"), "After one", { sibling: p.at("One"), before: false });
    expect(p.text()).toContain("- One\n  - Under\n- After one\n- Two\n");
    addBox(p.fresh(), p.at("E"), "First", { sibling: p.at("One"), before: true });
    expect(p.text()).toContain("###### E\n\n- First\n- One\n");
    addBox(p.fresh(), p.at("E"), "Last");
    expect(p.text().endsWith("- Two\n- Last\n")).toBe(true);
  });

  it("writes a new bullet with the mark its siblings use", () => {
    const p = page(`${SIX}\n* One\n`);
    addBox(p.fresh(), p.at("E"), "Two");
    expect(p.text().endsWith("* One\n* Two\n")).toBe(true);
  });

  it("renames a bullet: only its words change", () => {
    const p = page(`${SIX}\n- One\n  - [ ] Task\n`);
    expect(renameBox(p.fresh(), p.at("Task"), "  Ship   it ")).toBe("Ship it");
    expect(p.text().endsWith("- One\n  - [ ] Ship it\n")).toBe(true);
  });

  it("deletes a bullet with everything under it, one at a time back up the branch", () => {
    const p = page(`${SIX}\n- One\n  - Two\n    - Three\n\nAfter.\n`);
    expect(deleteBox(p.fresh(), p.at("Three"))).toBe("deleted");
    expect(p.text()).toBe(`${SIX}\n- One\n  - Two\n\nAfter.\n`);
    expect(deleteBox(p.fresh(), p.at("One"))).toBe("deleted");
    expect(p.text()).toBe(`${SIX}\n\nAfter.\n`);
    expect(levels(p).at(-1)).toBe("6 E");
  });

  it("reorders bullets among their siblings, text after the list staying put", () => {
    const p = page(`${SIX}\n- One\n  - Under\n- Two\n- Three\n\nAfter.\n`);
    moveBox(p.fresh(), p.at("Three"), { before: p.at("One"), after: null });
    expect(p.text()).toBe(`${SIX}\n- Three\n- One\n  - Under\n- Two\n\nAfter.\n`);
    moveBox(p.fresh(), p.at("Three"), { before: null, after: p.at("Two") });
    expect(p.text()).toBe(`${SIX}\n- One\n  - Under\n- Two\n- Three\n\nAfter.\n`);
  });

  it("still writes headings down to the sixth level", () => {
    const p = page("# T\n\n## A\n");
    addBox(p.fresh(), p.at("A"), "B");
    expect(p.text()).toBe("# T\n\n## A\n\n### B\n");
  });
});

it("writes a missing title under the doc's properties, not above them", () => {
  const p = page("---\ntags: a\n---\nIntro\n\n## A\n");
  expect(renameBox(p.fresh(), 0, "Plan")).toBe("Plan");
  expect(p.text()).toBe("---\ntags: a\n---\n# Plan\n\nIntro\n\n## A\n");
});
