import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { findHighlight, findMatches, setFind } from "./find.ts";

describe("⌘F on the page", () => {
  it("finds every match, ignoring case", () => {
    const state = EditorState.create({ doc: "Sweater party. The worst SWEATER wins a sweater." });
    expect(findMatches(state, "sweater").map((m) => m.from)).toEqual([0, 25, 40]);
    expect(findMatches(state, "reindeer")).toEqual([]);
    expect(findMatches(state, "")).toEqual([]);
  });

  it("marks every match, the one on now apart, and follows edits", () => {
    const state = EditorState.create({ doc: "a cat, a cat", extensions: [findHighlight()] });
    const on = state.update({ effects: setFind.of({ query: "cat", at: 1 }) }).state;
    const marks = (s: EditorState) => {
      const out: string[] = [];
      s.field(findHighlight()).deco.between(0, s.doc.length, (from, to, d) => {
        out.push(`${String(from)}-${String(to)} ${(d.spec as { class: string }).class}`);
      });
      return out;
    };
    expect(marks(on)).toEqual(["2-5 cm-find-hit", "9-12 cm-find-now"]);
    const typed = on.update({ changes: { from: 0, insert: "cat " } }).state;
    expect(marks(typed)).toHaveLength(3);
  });
});
