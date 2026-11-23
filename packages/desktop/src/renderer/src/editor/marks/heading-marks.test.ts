import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { headingMarks, setPageMarks } from "./heading-marks.ts";

const doc = "# Party\n\n## Food\n\nPizza\n\n## Music\n";

/** What's drawn on each line: its widgets' kinds and its line class. */
function drawn(state: EditorState) {
  const out: string[] = [];
  state.field(headingMarks()).deco.between(0, state.doc.length, (from, _to, d) => {
    const line = state.doc.lineAt(from).text;
    const spec = d.spec as { class?: string; widget?: { kind: string; marks: object } };
    out.push(
      `${line}: ${spec.class ?? `${spec.widget?.kind ?? ""} ${JSON.stringify(spec.widget?.marks)}`}`,
    );
  });
  return out;
}

describe("heading marks", () => {
  const marked = (readOnly: boolean) =>
    EditorState.create({
      doc,
      extensions: [headingMarks(), EditorState.readOnly.of(readOnly)],
    }).update({
      effects: setPageMarks.of({
        headings: [
          { at: doc.indexOf("## Food"), section: "s1", marks: { status: "done", owner: "duy" } },
          { at: doc.indexOf("## Music"), section: "s2", marks: {} },
        ],
        people: [{ handle: "duy", name: "Duy", icon: "owl" }],
        pick: () => undefined,
      }),
    }).state;

  it("puts owner before a heading, status after, and fades a done one", () => {
    expect(drawn(marked(false))).toEqual([
      "## Food: cm-heading-done",
      '## Food: owner {"status":"done","owner":"duy"}',
      '## Food: status {"status":"done","owner":"duy"}',
      "## Music: owner {}",
      "## Music: status {}",
    ]);
  });

  it("shows no empty slots on a page that can't change", () => {
    expect(drawn(marked(true)).filter((x) => x.startsWith("## Music"))).toEqual([]);
  });

  it("keeps the marks on their headings as text is typed above", () => {
    const moved = marked(false).update({ changes: { from: 0, insert: "Intro\n\n" } }).state;
    expect(drawn(moved)[1]).toBe('## Food: owner {"status":"done","owner":"duy"}');
  });
});
