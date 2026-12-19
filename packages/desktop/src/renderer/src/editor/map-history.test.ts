import { EditorState, Transaction, type TransactionSpec } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { describe, expect, it, vi } from "vitest";
import map from "../regions/MapView.tsx?raw";

vi.mock("../bridge.ts", () => ({ anur: { call: vi.fn(() => Promise.resolve({})) } }));
const { asOneStep, changeMap, chatDid, chatStepsIn, docHistory, redoStep, stepsIn, undoStep } =
  await import("./map-history.ts");
type Step = ReturnType<typeof stepsIn>[number];

/** A page with the doc's history, and the map steps each change applied, in order. */
function page(doc = "# Plan\n") {
  let state = EditorState.create({ doc, extensions: docHistory() });
  const applied: Step[] = [];
  const chat: { done: boolean; type: string }[] = [];
  const view = {
    get state() {
      return state;
    },
    dispatch(spec: TransactionSpec | Transaction) {
      const tr = spec instanceof Transaction ? spec : state.update(spec);
      state = tr.state;
      applied.push(...stepsIn(tr));
      chat.push(...chatStepsIn(tr).map((c) => ({ done: c.done, type: c.act.type })));
    },
  } as unknown as EditorView;
  const type = (text: string) => {
    view.dispatch({ changes: { from: state.doc.length, insert: text }, userEvent: "input.map" });
  };
  return { view, applied, chat, type, text: () => state.doc.toString() };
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
    // The undo carries the record of the parents it rolled, shared with the step (38.16).
    expect(p.applied.at(-1)).toMatchObject({ ...mark(null, "done"), back: true });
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

describe("the chat follows ⌘Z on what it landed", () => {
  it("is told an option's use was taken back with its text, and done again on redo", () => {
    const p = page();
    asOneStep(p.view, () => {
      p.type("Option text\n");
      p.view.dispatch({
        effects: chatDid({
          type: "option",
          thread: "t1",
          path: "Plan.md",
          option: "o1",
          how: "replace",
        }),
      });
    });
    // The first doing is the chat's own: it isn't told again.
    expect(p.chat).toEqual([]);
    undoStep(p.view);
    expect(p.text()).toBe("# Plan\n");
    expect(p.chat).toEqual([{ done: false, type: "option" }]);
    redoStep(p.view);
    expect(p.text()).toBe("# Plan\nOption text\n");
    expect(p.chat.at(-1)).toEqual({ done: true, type: "option" });
  });

  it("goes with an edit dispatched in the same transaction", () => {
    const p = page();
    p.view.dispatch({
      changes: { from: 7, insert: "Applied\n" },
      userEvent: "apply",
      effects: chatDid({ type: "landed", thread: "t1", path: "Plan.md", section: ["Plan"] }),
    });
    undoStep(p.view);
    expect(p.chat).toEqual([{ done: false, type: "landed" }]);
  });
});

describe("a step taken off the map", () => {
  it("is a step of its own that ⌘Z takes back and ⇧⌘Z does again, with no edit", () => {
    const p = page();
    p.view.dispatch({
      effects: chatDid({
        type: "step-off",
        thread: "t1",
        path: "Plan.md",
        action: "a1",
        off: true,
      }),
    });
    expect(p.chat).toEqual([]);
    undoStep(p.view);
    expect(p.chat).toEqual([{ done: false, type: "step-off" }]);
    redoStep(p.view);
    expect(p.chat.at(-1)).toEqual({ done: true, type: "step-off" });
  });

  it("tells the chat to skip it, or put it back, as the step now stands", async () => {
    const bridge = await import("../bridge.ts");
    const { chatFollows } = await import("./chat-undo.ts");
    // eslint-disable-next-line @typescript-eslint/unbound-method -- a vi.fn, read for its calls
    const call = vi.mocked(bridge.anur.call);
    const at = { type: "step-off" as const, thread: "t1", path: "Plan.md", action: "a1" };
    call.mockClear();
    chatFollows({ act: { ...at, off: true }, done: false, text: "# Plan\n" });
    chatFollows({ act: { ...at, off: false }, done: false, text: "# Plan\n" });
    expect(call.mock.calls.map((c) => (c[1] as { skip: boolean }).skip)).toEqual([false, true]);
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
