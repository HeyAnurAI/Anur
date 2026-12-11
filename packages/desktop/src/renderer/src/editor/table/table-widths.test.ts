import { EditorState, Transaction, type TransactionSpec } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { describe, expect, it } from "vitest";
import { TableWidget } from "./table-widget.ts";
import { sizesTables, tableWidths, widthsLoaded, widthsOf } from "./table-widths.ts";
import { buildLivePreview } from "../live-preview/live-preview.ts";
import { docHistory, invertStep, mapStep, redoStep, undoStep } from "../map-history.ts";
import { markdownSupport } from "../sections.ts";

const DOC = "Intro\n\n| Stage | Who |\n| --- | --- |\n| Beta | Team |\n\nEnd";
const KEY = "Stage | Who";
const make = (sized = true) =>
  EditorState.create({
    doc: DOC,
    extensions: [markdownSupport(), ...(sized ? [tableWidths] : [])],
  });
const step = (before: number[] | null, after: number[] | null) =>
  mapStep.of({
    kind: "widths",
    path: "doc.md",
    before: { [KEY]: before },
    after: { [KEY]: after },
  });
const tableIn = (state: EditorState) => {
  let found: TableWidget | undefined;
  buildLivePreview(state).between(0, state.doc.length, (_from, _to, deco) => {
    const w = (deco.spec as { widget?: unknown }).widget;
    if (w instanceof TableWidget) found = w;
  });
  return found;
};

describe("the widths of a table's columns on the page", () => {
  it("are none until someone drags a column, then the widths they left", () => {
    const state = make();
    expect(widthsOf(state, KEY)).toBeNull();
    expect(tableIn(state)?.widths).toBeNull();
    const sized = state.update({ effects: step(null, [120, 300]) }).state;
    expect(widthsOf(sized, KEY)).toEqual([120, 300]);
    expect(tableIn(sized)?.widths).toEqual([120, 300]);
  });

  it("go back to the text's own when cleared", () => {
    const sized = make().update({ effects: step(null, [120, 300]) }).state;
    const cleared = sized.update({ effects: step([120, 300], null) }).state;
    expect(widthsOf(cleared, KEY)).toBeNull();
    expect(tableIn(cleared)?.widths).toBeNull();
  });

  it("are taken from what was kept when the page opens, under anything sized since", () => {
    const sized = make().update({ effects: step(null, [90, 90]) }).state;
    const loaded = sized.update({
      effects: widthsLoaded.of({ [KEY]: [200, 200], "Other | Table": [80, 80] }),
    }).state;
    expect(widthsOf(loaded, KEY)).toEqual([90, 90]);
    expect(widthsOf(loaded, "Other | Table")).toEqual([80, 80]);
  });

  it("are not used for a table whose columns no longer match them", () => {
    const state = make().update({ effects: step(null, [120, 300, 80]) }).state;
    expect(tableIn(state)?.widths).toBeNull();
  });

  it("can be dragged only where they are kept: on a page", () => {
    expect(sizesTables(make())).toBe(true);
    expect(tableIn(make())?.resizable).toBe(true);
    expect(sizesTables(make(false))).toBe(false);
    expect(tableIn(make(false))?.resizable).toBe(false);
  });

  it("a resize is one step: ⌘Z takes it back and ⇧⌘Z does it again", () => {
    expect(invertStep(step(null, [120, 300]).value)).toMatchObject({
      before: { [KEY]: [120, 300] },
      after: { [KEY]: null },
    });
    let state = EditorState.create({
      doc: DOC,
      extensions: [markdownSupport(), tableWidths, docHistory()],
    });
    const view = {
      get state() {
        return state;
      },
      dispatch(spec: TransactionSpec | Transaction) {
        state = (spec instanceof Transaction ? spec : state.update(spec)).state;
      },
    } as unknown as EditorView;
    view.dispatch({ effects: step(null, [120, 300]) });
    expect(widthsOf(state, KEY)).toEqual([120, 300]);
    undoStep(view);
    expect(widthsOf(state, KEY)).toBeNull();
    redoStep(view);
    expect(widthsOf(state, KEY)).toEqual([120, 300]);
  });
});
