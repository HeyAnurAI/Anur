import { ensureSyntaxTree } from "@codemirror/language";
import { EditorSelection, EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { barStateFor } from "./format-bar.ts";
import { livePreview } from "./live-preview/live-preview.ts";
import { markdownSupport } from "./sections.ts";

const DOC =
  "## Scope\n\nShip on **Friday** and *maybe* ~~Monday~~.\n\n- One\n1. Two\n\n```\ncode here\n```\n";
const select = (words: string, doc = DOC, readOnly = false) => {
  const from = doc.indexOf(words);
  const state = EditorState.create({
    doc,
    selection: EditorSelection.range(from, from + words.length),
    extensions: [markdownSupport(), livePreview, EditorState.readOnly.of(readOnly)],
  });
  // Creating a state gives the parse 20 ms; finish it, and hand the tree to the state.
  if (!ensureSyntaxTree(state, state.doc.length, 5000)) throw new Error("the parse didn't finish");
  return state.update({}).state;
};

describe("the bar over a selection", () => {
  it("is there for selected text, and not for a cursor, code or a page that can't be edited", () => {
    expect(barStateFor(select("Ship on"))).not.toBeNull();
    expect(barStateFor(select(""))).toBeNull();
    expect(barStateFor(select("code here"))).toBeNull();
    expect(barStateFor(select("Ship on", DOC, true))).toBeNull();
  });

  it("lights a style every selected word has", () => {
    expect([...(barStateFor(select("Friday"))?.styles ?? [])]).toEqual(["bold"]);
    expect([...(barStateFor(select("**Friday**"))?.styles ?? [])]).toEqual(["bold"]);
    expect([...(barStateFor(select("maybe"))?.styles ?? [])]).toEqual(["italic"]);
    expect([...(barStateFor(select("Monday"))?.styles ?? [])]).toEqual(["strike"]);
    expect([...(barStateFor(select("on **Friday**"))?.styles ?? [])]).toEqual([]);
    expect([...(barStateFor(select("Ship on"))?.styles ?? [])]).toEqual([]);
  });

  it("lights the heading or the list of the selection's first line", () => {
    expect(barStateFor(select("Scope"))).toMatchObject({ heading: 2, list: null });
    expect(barStateFor(select("One"))).toMatchObject({ heading: 0, list: "bullet" });
    expect(barStateFor(select("Two"))).toMatchObject({ heading: 0, list: "number" });
    expect(barStateFor(select("Ship"))).toMatchObject({ heading: 0, list: null });
  });
});
