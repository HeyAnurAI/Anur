import { EditorSelection, EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { livePreview } from "../live-preview/live-preview.ts";
import { markdownSupport } from "../sections.ts";
import { richPasteFor } from "./rich-paste.ts";

const make = (doc: string, at = doc.length, readOnly = false) =>
  EditorState.create({
    doc,
    selection: EditorSelection.cursor(at),
    extensions: [markdownSupport(), livePreview, EditorState.readOnly.of(readOnly)],
  });
const HTML = "<h2>Scope</h2><p>Ship on <b>Friday</b></p><ul><li>One</li><li>Two</li></ul>";
const clip = { html: HTML, plain: "Scope\nShip on Friday\nOne\nTwo", files: 0 };
const MARKDOWN = "## Scope\n\nShip on **Friday**\n\n- One\n- Two";

describe("what a paste from a doc editor puts on the page", () => {
  it("is the copy's formatting as Markdown", () => {
    expect(richPasteFor(make("Notes\n\n"), clip)).toBe(MARKDOWN);
  });

  it("lands as its own lines after an empty line, through the paste guard", () => {
    const state = make("Notes\n\n");
    const pasted = state.update({
      ...state.replaceSelection(MARKDOWN),
      userEvent: "input.paste",
    }).state;
    expect(pasted.doc.toString()).toBe(`Notes\n\n${MARKDOWN}`);
  });

  it("is left to the plain text inside code", () => {
    expect(richPasteFor(make("```\nlet a\n```", 6), clip)).toBeNull();
    expect(richPasteFor(make("Run `npm i` now", 7), clip)).toBeNull();
  });

  it("is left alone on a page that can't be edited, or with no HTML", () => {
    expect(richPasteFor(make("Notes", 5, true), clip)).toBeNull();
    expect(richPasteFor(make("Notes"), { ...clip, html: "" })).toBeNull();
  });

  it("leaves a copied picture to its file, but keeps words that come with a picture", () => {
    const picture = { html: '<img src="https://example.com/a.png" alt="A">', plain: "", files: 1 };
    expect(richPasteFor(make("Notes"), picture)).toBeNull();
    // Word and Excel copy a picture of the text beside the text itself.
    expect(richPasteFor(make("Notes"), { ...clip, files: 1 })).toBe(MARKDOWN);
  });
});
