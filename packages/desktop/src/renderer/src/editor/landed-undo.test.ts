import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { landedSpans, spanOf, trackSpan } from "./landed-undo.ts";

const DOC = "# Budget\n\n## Flights\n\n400 euros.\n\n## Hotel\n\n600 euros.\n";
const HOTEL = "## Hotel\n\n600 euros.\n";
// The agent's edit, filed under Hotel: it adds a section after it.
const EDITED = "## Hotel\n\n600 euros.\n\n## Total\n\n1,000 euros.\n";

describe("an agent's landed edit, taken back", () => {
  it("is the span it wrote, a new section after its own included, wherever typing moves it", () => {
    const start = DOC.indexOf(HOTEL);
    let state = EditorState.create({ doc: DOC, extensions: [landedSpans] });
    state = state.update({
      changes: { from: start, to: start + HOTEL.length, insert: EDITED },
      effects: trackSpan.of({ id: "e1", span: { from: start, to: start + EDITED.length } }),
    }).state;
    // Typing before the edit and right after it stays outside its span.
    state = state.update({ changes: { from: DOC.indexOf("400"), insert: "About " } }).state;
    state = state.update({ changes: { from: state.doc.length, insert: "\n## Visa\n" } }).state;
    const span = spanOf(state, "e1");
    if (!span) throw new Error("not tracked");
    expect(state.sliceDoc(span.from, span.to)).toBe(EDITED);
    state = state.update({
      changes: { from: span.from, to: span.to, insert: HOTEL },
      effects: trackSpan.of({ id: "e1", span: null }),
    }).state;
    expect(state.doc.toString()).toBe(
      "# Budget\n\n## Flights\n\nAbout 400 euros.\n\n## Hotel\n\n600 euros.\n\n## Visa\n",
    );
    expect(spanOf(state, "e1")).toBeNull();
  });
});
