import { undoDepth } from "@codemirror/commands";
import { EditorState, type Transaction, type TransactionSpec } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { docHistory } from "../../desktop/src/renderer/src/editor/map-history.ts";
import { changesFor } from "./agent-changes.ts";
import { draftEnd, draftStep, heldWhileDrafting, type Drafting } from "./map-draft.ts";

const MAP = "# Trip\n\n## Where\n\nSomewhere warm.\n";
const BUDGET = { op: "add", parent: ["Trip"], name: "Budget", text: "About €2,000." };
const FLIGHTS = { op: "add", parent: ["Trip", "Budget"], name: "Flights" };

/** A map as the web holds it, with the draft hold on. */
function mapOf(text: string) {
  let drafting: Drafting | null = null;
  let state = EditorState.create({
    doc: text,
    extensions: [docHistory(), heldWhileDrafting(() => drafting)],
  });
  const apply = (spec: TransactionSpec) => {
    const tr: Transaction = state.update(spec);
    state = tr.state;
    return tr;
  };
  return {
    text: () => state.doc.toString(),
    undo: () => undoDepth(state),
    draft: (turn: string, raw: unknown[]) => {
      const step = draftStep(state, drafting, turn, raw);
      if (!step) return false;
      drafting = step.drafting;
      apply(step.spec);
      return true;
    },
    end: () => {
      if (drafting) apply(draftEnd(drafting));
      drafting = null;
    },
    type: (insert: string) => apply({ changes: { from: 0, insert }, userEvent: "input" }),
  };
}

describe("a chat's map changes shown as it writes them", () => {
  it("shows each set written so far in place of the last, off the undo stack", () => {
    const m = mapOf(MAP);
    expect(m.draft("t1", [BUDGET])).toBe(true);
    expect(m.text()).toContain("## Budget\n\nAbout €2,000.");
    expect(m.draft("t1", [BUDGET, FLIGHTS])).toBe(true);
    const landed = changesFor(MAP, [BUDGET, FLIGHTS] as never);
    if ("refused" in landed) throw new Error(landed.refused);
    expect(m.text()).toBe(landed.text);
    expect(m.undo()).toBe(0);
  });

  it("goes back to the map as it was, exactly, when the call lands or the turn ends", () => {
    const m = mapOf(MAP);
    m.draft("t1", [BUDGET]);
    m.draft("t1", [BUDGET, FLIGHTS]);
    m.end();
    expect(m.text()).toBe(MAP);
    expect(m.undo()).toBe(0);
  });

  it("holds the person's edits while it shows, and takes them again after", () => {
    const m = mapOf(MAP);
    m.draft("t1", [BUDGET]);
    m.type("x");
    expect(m.text().startsWith("x")).toBe(false);
    m.end();
    m.type("x");
    expect(m.text()).toBe(`x${MAP}`);
  });

  it("shows nothing for another turn's, a part-written change or one that doesn't apply", () => {
    const m = mapOf(MAP);
    m.draft("t1", [BUDGET]);
    expect(m.draft("t2", [FLIGHTS])).toBe(false);
    const fresh = mapOf(MAP);
    expect(fresh.draft("t1", [{ op: "add", parent: ["Trip"] }])).toBe(false);
    expect(fresh.draft("t1", [{ op: "delete", box: ["Trip", "Nowhere"] }])).toBe(false);
    expect(fresh.text()).toBe(MAP);
  });
});
