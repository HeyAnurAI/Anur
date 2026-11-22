import { buildSectionTree } from "@anur/core";
import { EditorState, type ChangeSpec } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { nextBoxes, type Kept } from "./box-ids.ts";

const sections = (text: string) => buildSectionTree(text, { fileName: "Map.md" }).sections;

function edit(text: string, changes: (text: string) => ChangeSpec) {
  let n = 0;
  const mint = () => `b${String(n++)}`;
  const was: Kept[] = nextBoxes([], sections(text), (f) => f, mint);
  const tr = EditorState.create({ doc: text }).update({ changes: changes(text) });
  const to = tr.state.doc.toString();
  const now = nextBoxes(was, sections(to), (f) => tr.changes.mapPos(f, 1), mint);
  const id = (list: Kept[], name: string) => list.find((b) => b.path.at(-1) === name)?.id;
  return { was: (name: string) => id(was, name), now: (name: string) => id(now, name) };
}

const MAP = "# Trip\n\n## Where\n\n### Lisbon\n\n## When\n";
const swap = (a: string, b: string) => (t: string) => ({
  from: t.indexOf(a),
  to: t.indexOf(a) + a.length,
  insert: b,
});

describe("a box's ID", () => {
  it("stays through a rename, and its children's too", () => {
    const r = edit(MAP, swap("Where", "Places"));
    expect(r.now("Places")).toBe(r.was("Where"));
    expect(r.now("Lisbon")).toBe(r.was("Lisbon"));
  });

  it("stays through the title's rename", () => {
    const r = edit(MAP, swap("Trip", "Holiday"));
    expect(r.now("When")).toBe(r.was("When"));
    expect(r.now("Holiday")).toBe(r.was("Trip"));
  });

  it("stays through a move", () => {
    const r = edit(MAP, (t) => ({
      from: t.indexOf("## Where"),
      to: t.length,
      insert: "## When\n\n### Where\n\n#### Lisbon\n",
    }));
    expect(r.now("Where")).toBe(r.was("Where"));
    expect(r.now("Lisbon")).toBe(r.was("Lisbon"));
  });

  it("isn't taken by a box added in front of it", () => {
    const r = edit(MAP, (t) => ({ from: t.indexOf("## When"), insert: "## Budget\n\n" }));
    expect(r.now("When")).toBe(r.was("When"));
    expect(r.now("Budget")).not.toBe(r.was("When"));
  });

  it("isn't taken from a box that was deleted", () => {
    const r = edit(MAP, swap("### Lisbon\n\n", ""));
    expect(r.now("When")).toBe(r.was("When"));
    expect(r.now("Lisbon")).toBeUndefined();
  });
});
