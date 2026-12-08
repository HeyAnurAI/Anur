import { describe, expect, it } from "vitest";
import type { ThreadView } from "../../../shared/ipc-contract.ts";
import type { Box } from "./map-boxes.ts";
import { deletable, deleteAct, nextSuggestion } from "./map-delete.ts";

const chat = (over: Partial<ThreadView> = {}) =>
  ({ id: "t1", title: "/plan", busy: false, items: [], ...over }) as unknown as ThreadView;

const box = (over: Partial<Box>): Box =>
  ({ id: "s1", kind: "section", index: 1, parent: "s0", heading: "", x: 0, y: 0, ...over }) as Box;

const title = box({ id: "s0", index: 0, parent: null });
const section = box({ id: "s1", index: 1 });
const task = box({ id: "s2", index: 2, marks: { status: "pending" } });
const option = (id: string, y: number) =>
  box({
    id: `o:${id}`,
    kind: "option",
    parent: "t:t1",
    y,
    thread: chat(),
    option: { id, title: id, text: id },
  });
const label = box({ id: "t:t1", kind: "thread", thread: chat() });
const laid = [title, section, task, label, option("a", 10), option("b", 20), option("c", 30)];

describe("Delete on the map: one rule for what's picked", () => {
  it("removes a solid box, a task too, with what's under it; never the title", () => {
    expect(deleteAct(laid, new Set(), section)).toEqual({ kind: "remove", boxes: [section] });
    expect(deleteAct(laid, new Set(), task)).toEqual({ kind: "remove", boxes: [task] });
    expect(deleteAct(laid, new Set(), title)).toEqual({ kind: "none" });
  });

  it("drops a pale suggestion, never its section", () => {
    const b = option("b", 20);
    expect(deleteAct(laid, new Set(), b)).toEqual({ kind: "drop", box: b });
  });

  it("sets a proposed edit aside, a check's fix or a whole proposal alike", () => {
    const edit = box({ id: "p:t1", kind: "edit", thread: chat() });
    expect(deleteAct(laid, new Set(), edit)).toEqual({ kind: "drop", box: edit });
    const lost = box({ id: "p:t2", kind: "edit" });
    expect(deleteAct(laid, new Set(), lost)).toEqual({ kind: "none" });
  });

  it("closes a chat from its label, unless it's still working", () => {
    expect(deleteAct(laid, new Set(), label)).toEqual({ kind: "close", thread: label.thread });
    const busy = { ...label, thread: chat({ busy: true }) };
    expect(deleteAct(laid, new Set(), busy)).toMatchObject({ kind: "none", why: /still working/ });
  });

  it("takes several kinds picked together, each by its own rule", () => {
    const b = option("b", 20);
    const other = box({ id: "t:t2", kind: "thread", thread: chat({ id: "t2" }) });
    const theirs = box({
      id: "o:z",
      kind: "option",
      parent: "t:t2",
      thread: chat({ id: "t2" }),
      option: { id: "z", title: "z", text: "z" },
    });
    const all = [...laid, other, theirs];
    // A section, an idea of one chat, and another chat's label with its idea.
    expect(deleteAct(all, new Set(["s2", "o:b", "t:t2", "o:z"]), null)).toEqual({
      kind: "many",
      boxes: [task],
      // The closing chat's own idea goes with it, not as a drop of its own.
      drops: [b],
      chats: [other.thread],
    });
    // Ideas alone: each dropped.
    expect(deleteAct(laid, new Set(["o:a", "o:b"]), null)).toMatchObject({
      kind: "many",
      boxes: [],
      drops: [{ id: "o:a" }, { id: "o:b" }],
      chats: [],
    });
    // A plan's label with its tasks: the chat closes, once.
    expect(deleteAct(laid, new Set(["t:t1", "o:a", "o:b", "o:c"]), null)).toMatchObject({
      kind: "many",
      drops: [],
      chats: [{ id: "t1" }],
    });
  });

  it("leaves what hangs off a section that goes, and a chat still working", () => {
    const under = box({ id: "t:t3", kind: "thread", parent: "s1", thread: chat({ id: "t3" }) });
    // The label hangs off s1, which goes: only the section is removed.
    expect(deleteAct([...laid, under], new Set(["s1", "t:t3"]), null)).toEqual({
      kind: "remove",
      boxes: [section],
    });
    const busy = box({ id: "t:t4", kind: "thread", thread: chat({ id: "t4", busy: true }) });
    expect(deleteAct([...laid, busy], new Set(["t:t4", "o:a"]), null)).toMatchObject({
      kind: "many",
      drops: [{ id: "o:a" }],
      chats: [],
      why: /still working/,
    });
    expect(deleteAct([...laid, busy], new Set(["t:t4", "s1"]), null)).toEqual({
      kind: "remove",
      boxes: [section],
    });
  });

  it("says what a selection box may pick: what Delete can act on", () => {
    expect(laid.filter(deletable).map((b) => b.id)).toEqual([
      "s1",
      "s2",
      "t:t1",
      "o:a",
      "o:b",
      "o:c",
    ]);
    expect(
      deletable(
        box({ id: "o:x", kind: "option", thread: chat(), fold: { open: false, count: 1 } }),
      ),
    ).toBe(false);
    expect(deletable(box({ id: "l:x", kind: "link" }))).toBe(false);
  });

  it("removes the sections picked together, whatever else is picked", () => {
    expect(deleteAct(laid, new Set(["s1", "s2"]), option("a", 10))).toEqual({
      kind: "remove",
      boxes: [section, task],
    });
  });

  it("does nothing with nothing picked, or on a fold or a link", () => {
    expect(deleteAct(laid, new Set(), null)).toEqual({ kind: "none" });
    const fold = box({ id: "k:x", kind: "option", fold: { open: false, count: 2, items: [] } });
    expect(deleteAct(laid, new Set(), fold)).toEqual({ kind: "none" });
    expect(deleteAct(laid, new Set(), box({ id: "l:x", kind: "link" }))).toEqual({ kind: "none" });
  });

  it("picks the next suggestion once one is kept or dropped, below first, then above", () => {
    expect(nextSuggestion(laid, option("b", 20))?.id).toBe("o:c");
    expect(nextSuggestion(laid, option("c", 30))?.id).toBe("o:b");
    expect(nextSuggestion([label, option("a", 10)], option("a", 10))).toBeNull();
  });
});
