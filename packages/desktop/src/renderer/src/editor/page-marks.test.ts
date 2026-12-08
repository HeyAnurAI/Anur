import { EditorState } from "@codemirror/state";
import { buildSectionTree } from "@anur/core";
import { describe, expect, it } from "vitest";
import { pageMarkAt, pageMarks, pageMarksOf, setPageMarks } from "./page-marks.ts";

const DOC = "# Plan\n\n## Launch\n\n### Email Arjun the beta link ◌\n\nThe invite.\n";

describe("a heading's marks on the page", () => {
  it("lets an edit take out a heading with a status, before its marks are read again", () => {
    let state = EditorState.create({ doc: DOC, extensions: pageMarks(() => undefined) });
    const tree = buildSectionTree(DOC, { fileName: "Plan.md" });
    state = state.update({ effects: setPageMarks.of(pageMarksOf(state, tree)) }).state;
    const line = state.doc.toString().indexOf("### Email");
    expect(pageMarkAt(state, line).status).toBe("pending");
    // As ⌘Z on a kept task does: the heading and its text go in one change.
    const to = DOC.length;
    expect(() => state.update({ changes: { from: line, to } })).not.toThrow();
    const after = state.update({ changes: { from: line, to } }).state;
    expect(after.doc.toString()).toBe("# Plan\n\n## Launch\n\n");
  });
});
