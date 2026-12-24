import { buildSectionTree } from "@anur/core";
import { describe, expect, it } from "vitest";
import type { ThreadView } from "../../../shared/ipc-contract.ts";
import { pageOptionRows } from "./page-options.ts";

const PLAN = `# Launch Plan

We launch Tally in March.

## Pricing

Free for up to 3 people.

### Model

Still open.

## Risks

- Splitwise is free.
`;
const tree = buildSectionTree(PLAN, { fileName: "Launch Plan.md" });
const PRICING = ["Launch Plan", "Pricing"];

type Item = ThreadView["items"][number];
const thread = (
  id: string,
  path: string[],
  items: Item[],
  over: Partial<ThreadView> = {},
): ThreadView => ({
  id,
  section: "s",
  path,
  title: `Chat ${id}`,
  closed: false,
  busy: false,
  reads: [],
  items,
  options: [],
  tokens: null,
  purpose: null,
  agent: "claude-code",
  ...over,
});
const options = (ids: string[], extra: Partial<Extract<Item, { kind: "options" }>> = {}): Item => ({
  kind: "options",
  turn: "1",
  options: ids.map((id) => ({ id, title: `Option ${id}`, text: `About ${id}` })),
  used: null,
  explored: [],
  within: null,
  heading: null,
  several: false,
  added: [],
  skipped: [],
  ...extra,
});
const rows = (threads: ThreadView[], unfolded: string[] = [], writable = true) =>
  pageOptionRows({
    tree,
    threads,
    docPath: "Launch Plan.md",
    unfolded: new Set(unfolded),
    writable,
  });

describe("a chat's options on the page", () => {
  it("shows nothing for a doc whose chats offered none", () => {
    expect(rows([])).toEqual([]);
    expect(rows([thread("a", PRICING, [])])).toEqual([]);
  });

  it("puts a chat's open options in one row under their section, in the order offered", () => {
    const [row, ...more] = rows([thread("a", PRICING, [options(["x", "y", "z"])])]);
    expect(more).toEqual([]);
    expect(row).toMatchObject({ path: PRICING, thread: "a", label: "Chat a", fold: null });
    expect(row?.options.map((o) => [o.title, o.keep, o.drop, o.explore, o.passed])).toEqual([
      ["Option x", true, true, true, false],
      ["Option y", true, true, true, false],
      ["Option z", true, true, true, false],
    ]);
  });

  it("puts a choice named after a subsection under that subsection", () => {
    const [row] = rows([thread("a", PRICING, [options(["x", "y"], { heading: "Model" })])]);
    expect(row?.path).toEqual([...PRICING, "Model"]);
  });

  it("folds the options passed over once one is kept, and opens them in grey", () => {
    const kept = [thread("a", PRICING, [options(["x", "y", "z"], { used: "x" })])];
    const [shut] = rows(kept);
    expect(shut?.options).toEqual([]);
    expect(shut?.fold).toMatchObject({ count: 2, open: false });
    const [open] = rows(kept, [shut?.fold?.id ?? ""]);
    expect(open?.fold).toMatchObject({ count: 2, open: true });
    // Kept beside the one picked, never dropped again: the map's own rule.
    expect(open?.options.map((o) => [o.title, o.passed, o.keep, o.drop])).toEqual([
      ["Option y", true, true, false],
      ["Option z", true, true, false],
    ]);
  });

  it("leaves out a dropped option, a closed chat's, and tasks, which land by themselves", () => {
    expect(
      rows([thread("a", PRICING, [options(["x", "y"], { skipped: ["y"] })])])[0]?.options.map(
        (o) => o.id,
      ),
    ).toEqual(["x"]);
    expect(rows([thread("a", PRICING, [options(["x"])], { closed: true })])).toEqual([]);
    const task = options(["t"]);
    if (task.kind === "options") task.options = task.options.map((o) => ({ ...o, task: true }));
    expect(rows([thread("a", PRICING, [task])])).toEqual([]);
  });

  it("offers nothing to press on a read-only doc, or on an option being explored", () => {
    const set = [thread("a", PRICING, [options(["x"])])];
    expect(rows(set, [], false)[0]?.options[0]).toMatchObject({
      keep: false,
      drop: false,
      explore: false,
    });
    const busy = [thread("a", PRICING, [options(["x"], { explored: ["x"] })], { busy: true })];
    expect(rows(busy)[0]?.options[0]).toMatchObject({
      exploring: true,
      keep: false,
      explore: false,
    });
  });

  it("gives each chat its own row on one section", () => {
    const got = rows([
      thread("a", PRICING, [options(["x"])]),
      thread("b", PRICING, [options(["y"])]),
    ]);
    expect(got.map((r) => [r.thread, r.options.map((o) => o.id)])).toEqual([
      ["a", ["x"]],
      ["b", ["y"]],
    ]);
  });
});
