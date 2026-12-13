import { undo } from "@codemirror/commands";
import { EditorState } from "@codemirror/state";
import { describe, expect, it, vi } from "vitest";

vi.mock("../bridge.ts", () => ({ anur: { call: vi.fn(() => Promise.resolve({})) } }));
const { docHistory } = await import("./map-history.ts");
const { handover } = await import("./handover.ts");

/** A page on "# Plan" with "1. " typed before its name. */
function typed() {
  const state = EditorState.create({ doc: "# Plan\n", extensions: [docHistory()] });
  return state.update({ changes: { from: 2, insert: "1. " }, userEvent: "input.type" }).state;
}
const open = (path: string, text: string) =>
  EditorState.create({ doc: text, extensions: [docHistory(), handover.take(path, text)] });
/** The text after ⌘Z, or null with nothing to undo. */
function undone(state: EditorState): string | null {
  let text: string | null = null;
  undo({
    state,
    dispatch: (tr) => {
      text = tr.state.doc.toString();
    },
  });
  return text;
}

describe("a page opening in place of the one that closed for a rename", () => {
  it("keeps its text and undo under the new name, once", () => {
    const was = typed();
    handover.leave("Plan.md", was);
    handover.renamed("Plan.md", "1. Plan.md");
    expect(handover.textOf("Plan.md")).toBeNull();
    const text = handover.textOf("1. Plan.md");
    expect(text).toBe("# 1. Plan\n");
    expect(undone(open("1. Plan.md", text ?? ""))).toBe("# Plan\n");
    expect(undone(open("1. Plan.md", text ?? ""))).toBeNull();
  });

  it("gives nothing to another doc, or to one whose text is no longer the same", () => {
    handover.leave("Plan.md", typed());
    expect(undone(open("Other.md", "# 1. Plan\n"))).toBeNull();
    handover.leave("Plan.md", typed());
    expect(undone(open("Plan.md", "# Changed\n"))).toBeNull();
  });
});
