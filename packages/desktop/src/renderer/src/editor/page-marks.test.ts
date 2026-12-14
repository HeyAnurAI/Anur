import { EditorSelection, EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { buildSectionTree } from "@anur/core";
import { describe, expect, it } from "vitest";
import { pageMarkAt, pageMarks, pageMarksOf, setPageMarks } from "./page-marks.ts";

const DOC = "# Plan\n\n## Launch\n\n### Email Arjun the beta link ◌\n\nThe invite.\n";

/** A state with its marks read, the cursor at `at`. */
function marked(doc: string, at = 0) {
  const state = EditorState.create({
    doc,
    extensions: pageMarks,
    selection: EditorSelection.cursor(at),
  });
  const tree = buildSectionTree(doc, { fileName: "Plan.md" });
  return state.update({ effects: setPageMarks.of(pageMarksOf(state, tree)) }).state;
}

/** Every decoration the page draws, with where it is. */
function drawn(state: EditorState) {
  const out: { from: number; to: number; widget: boolean; cls: string | undefined }[] = [];
  for (const d of state.facet(EditorView.decorations))
    if (typeof d !== "function")
      d.between(0, state.doc.length, (from, to, v) => {
        const spec = v.spec as { widget?: unknown; class?: string };
        out.push({ from, to, widget: Boolean(spec.widget), cls: spec.class });
      });
  return out;
}

describe("a heading's marks on the page", () => {
  it("lets an edit take out a heading with a status, before its marks are read again", () => {
    const state = marked(DOC);
    const line = state.doc.toString().indexOf("### Email");
    expect(pageMarkAt(state, line).status).toBe("pending");
    // As ⌘Z on a kept task does: the heading and its text go in one change.
    const to = DOC.length;
    expect(() => state.update({ changes: { from: line, to } })).not.toThrow();
    const after = state.update({ changes: { from: line, to } }).state;
    expect(after.doc.toString()).toBe("# Plan\n\n## Launch\n\n");
  });

  // Harshit, 2026-12-13: status, owner, priority and due date are the map's to show.
  const TASK = "# Plan\n\n### Set the email footer ◌ @harshit-pi 🔽 📅 2026-12-20\n\nText.\n";
  const marks = TASK.indexOf(" ◌");
  const lineEnd = TASK.indexOf("\n\nText");

  it("draws no icon, avatar, flag or date for a heading's marks", () => {
    const state = marked(TASK);
    expect(pageMarkAt(state, TASK.indexOf("###")).owner).toBe("harshit-pi");
    expect(drawn(state).filter((d) => d.widget)).toEqual([]);
  });

  it("hides the marks' text, with the cursor elsewhere or on the heading", () => {
    for (const at of [0, TASK.indexOf("email")]) {
      const hidden = drawn(marked(TASK, at)).filter((d) => !d.cls && !d.widget);
      expect(hidden.map((d) => [d.from, d.to])).toEqual([[marks, lineEnd]]);
    }
  });
});
