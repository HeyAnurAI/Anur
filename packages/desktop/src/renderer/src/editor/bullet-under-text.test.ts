import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { bulletUnderText } from "./bullet-under-text.ts";
import { markdownSupport } from "./sections.ts";

/** Type `typed` where "|" is; the doc after, "|" at the cursor, or null when it is plain typing. */
function type(marked: string, typed: string): string | null {
  const at = marked.indexOf("|");
  const state = EditorState.create({
    doc: marked.replace("|", ""),
    extensions: [markdownSupport()],
  });
  const spec = bulletUnderText(state, at, typed);
  if (!spec) return null;
  const next = state.update(spec).state;
  const text = next.doc.toString();
  const head = next.selection.main.head;
  return `${text.slice(0, head)}|${text.slice(head)}`;
}

describe("bulletUnderText", () => {
  it("puts a blank line under a line of text before a dash, so the text stays text", () => {
    expect(type("Just tell me what you think?\n|", "-")).toBe("Just tell me what you think?\n\n-|");
  });

  it("does the same for the space after a dash already there", () => {
    expect(type("Just tell me what you think?\n-|", " ")).toBe(
      "Just tell me what you think?\n\n- |",
    );
  });

  it("works under a heading's text in a doc", () => {
    expect(type("## Plan\n\nShip in March.\n|\n\n## Next\n", "-")).toBe(
      "## Plan\n\nShip in March.\n\n-|\n\n## Next\n",
    );
  });

  it("leaves typing alone where no heading would come of it", () => {
    // After a blank line, a bullet already.
    expect(type("Text\n\n|", "-")).toBeNull();
    expect(type("Text\n\n-|", " ")).toBeNull();
    // A bullet under a bullet.
    expect(type("- one\n|", "-")).toBeNull();
    expect(type("- one\n-|", " ")).toBeNull();
    // Not at the start of a line, or not a lone dash.
    expect(type("Text\na|", "-")).toBeNull();
    expect(type("Text\n--|", " ")).toBeNull();
    // The first line has nothing above it.
    expect(type("|", "-")).toBeNull();
  });
});
