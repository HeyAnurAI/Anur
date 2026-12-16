import { ensureSyntaxTree } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { markdownSupport } from "../sections.ts";
import { OUTLINE_STEP, outlineDecorations } from "./outline.ts";

/** Each line's outline: whether it is a row, how far it is set in, and how many lines run down its left. */
function outline(doc: string) {
  // Creating a state gives the parse 20 ms; finish it, and hand the tree to the state.
  const created = EditorState.create({ doc, extensions: [markdownSupport()] });
  if (!ensureSyntaxTree(created, created.doc.length, 5000))
    throw new Error("the parse didn't finish");
  const state = created.update({}).state;
  const lines = new Map<number, { row: boolean; indent: number; rails: number }>();
  const set = outlineDecorations(state);
  set.between(0, state.doc.length, (from, _to, deco) => {
    const n = state.doc.lineAt(from).number;
    const was = lines.get(n) ?? { row: false, indent: -1, rails: 0 };
    const spec = deco.spec as { class?: string; attributes?: { style?: string } };
    if (spec.class?.includes("cm-lp-row")) was.row = true;
    const style = spec.attributes?.style ?? "";
    const indent = /--lp-indent: (\d+)px/.exec(style);
    if (indent) was.indent = Number(indent[1]) / OUTLINE_STEP;
    if (style) was.rails = (style.match(/linear-gradient/g) ?? []).length;
    lines.set(n, was);
  });
  return lines;
}

describe("the page's outline past the third heading level", () => {
  it("leaves headings 1 to 3 as headings", () => {
    expect(outline("# A\n\n## B\n\n### C\n\ntext").size).toBe(0);
  });

  it("draws 4 to 6 as rows, a step in for each level, with what is under them a step more", () => {
    const o = outline("### C\n\n#### D\n\n##### E\n\ntext under E\n\n#### F");
    expect(o.get(3)).toMatchObject({ row: true, indent: 0, rails: 0 });
    // The blank line between D and E is in D's branch: D's line runs through it.
    expect(o.get(4)).toMatchObject({ row: false, indent: 1, rails: 1 });
    expect(o.get(5)).toMatchObject({ row: true, indent: 1, rails: 1 });
    expect(o.get(7)).toMatchObject({ row: false, indent: 2, rails: 2 });
    expect(o.get(9)).toMatchObject({ row: true, indent: 0, rails: 0 });
  });

  it("ends a row's line at its last line of text, not on the blank lines after it", () => {
    const o = outline("#### D\n\n#### E\n\n- bullet\n\n#### F");
    // D has nothing under it: no line on the blank before E.
    expect(o.get(2)).toMatchObject({ indent: 1, rails: 0 });
    expect(o.get(5)).toMatchObject({ indent: 1, rails: 1 });
    expect(o.get(6)).toMatchObject({ indent: 1, rails: 0 });
  });
});
