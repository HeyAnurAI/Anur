import { EditorState, Transaction, type TransactionSpec } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { describe, expect, it, vi } from "vitest";
import map from "../regions/MapView.tsx?raw";

vi.mock("../bridge.ts", () => ({ anur: { call: vi.fn(() => Promise.resolve({})) } }));
const { asOneStep, changeMap, docHistory, redoStep, stepsIn, undoStep } =
  await import("./map-history.ts");
type Step = ReturnType<typeof stepsIn>[number];

/** A page with the doc's history, and the map steps each change applied, in order. */
function page(doc = "# Plan\n") {
  let state = EditorState.create({ doc, extensions: docHistory() });
  const applied: Step[] = [];
  const view = {
    get state() {
      return state;
    },
    dispatch(spec: TransactionSpec | Transaction) {
      const tr = spec instanceof Transaction ? spec : state.update(spec);
      state = tr.state;
      applied.push(...stepsIn(tr));
    },
  } as unknown as EditorView;
  const type = (text: string) => {
    view.dispatch({ changes: { from: state.doc.length, insert: text }, userEvent: "input.map" });
  };
  return { view, applied, type, text: () => state.doc.toString() };
}

const mark = (after: string | null, before: string | null): Step => ({
  kind: "marks",
  path: "Plan.md",
  items: [{ id: "a", before: { status: before }, after: { status: after } }],
});

describe("one history for the page and the map", () => {
  it("takes back the last thing done, a typed edit before an earlier mark", () => {
    const p = page();
    changeMap(p.view, mark("done", null));
    p.type("More\n");
    undoStep(p.view);
    expect(p.text()).toBe("# Plan\n");
    expect(p.applied).toHaveLength(1);
    undoStep(p.view);
    expect(p.applied.at(-1)).toEqual(mark(null, "done"));
  });

  it("redoes a mark as it was set", () => {
    const p = page();
    changeMap(p.view, mark("done", null));
    undoStep(p.view);
    redoStep(p.view);
    expect(p.applied.map((s) => s.kind === "marks" && s.items[0]?.after.status)).toEqual([
      "done",
      null,
      "done",
    ]);
  });

  it("takes several edits and a move made as one step back and forward together", () => {
    const p = page();
    p.type("Before\n");
    asOneStep(p.view, () => {
      p.type("A\n");
      p.type("B\n");
      changeMap(p.view, {
        kind: "places",
        path: "Plan.md",
        before: { a: { x: 1, y: 1 } },
        after: { a: null },
        why: "move",
      });
    });
    undoStep(p.view);
    expect(p.text()).toBe("# Plan\nBefore\n");
    expect(p.applied.at(-1)).toMatchObject({ kind: "places", after: { a: { x: 1, y: 1 } } });
    redoStep(p.view);
    expect(p.text()).toBe("# Plan\nBefore\nA\nB\n");
    undoStep(p.view);
    undoStep(p.view);
    expect(p.text()).toBe("# Plan\n");
  });

  it("keeps two steps apart when they weren't made as one", () => {
    const p = page();
    p.type("A\n");
    p.type("B\n");
    undoStep(p.view);
    expect(p.text()).toBe("# Plan\nA\n");
  });
});

describe("the map's changes go through the history", () => {
  // Any mark or place the map saved itself would be one ⌘Z can't take back.
  it("never saves a mark itself", () => {
    expect(map).not.toContain('"map:mark"');
  });
  it("saves a place itself only where a new box is first put down", () => {
    expect(map.match(/"map:save"/g)).toHaveLength(1);
    expect(map).toMatch(/placeNew\.current = null;[\s\S]{0,400}"map:save"/);
  });
});
