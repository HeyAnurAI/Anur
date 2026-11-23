import { buildSectionTree } from "@anur/core";
import { describe, expect, it } from "vitest";
import { mapBoxes } from "../../desktop/src/renderer/src/layout/map-boxes.ts";
import { fitsInBox } from "./agent-changes.ts";
import { nextBoxes, type Kept } from "./box-ids.ts";
import { addedWith, addOption } from "./options.ts";
import type { Options, Thread } from "./saved.ts";
import {
  explorePrompt,
  mapViews,
  threadBox,
  threadIdOf,
  threadsOn,
  waitsOnOption,
} from "./threads.ts";
import { withThreads } from "./upgrade.ts";

const TEXT = "# Trip\n\n## Where to stay\n\n## When\n";
const tree = buildSectionTree(TEXT, { fileName: "Map.md" });
let n = 0;
const boxes: Kept[] = nextBoxes(
  [],
  tree.sections,
  (f) => f,
  () => `b${String(n++)}`,
);
const id = (name: string) => boxes.find((b) => b.path.at(-1) === name)?.id ?? "";

const offer = (over: Partial<Options> = {}): Options => ({
  kind: "options",
  id: "set",
  box: id("Where to stay"),
  choice: "Area",
  within: null,
  options: [
    { id: "alfama", title: "Alfama", text: "Old lanes.", why: "Most character" },
    { id: "baixa", title: "Baixa", text: "Flat streets." },
  ],
  added: [],
  explored: [],
  skipped: [],
  ...over,
});

const thread = (over: Partial<Thread> = {}): Thread => ({
  id: "t1",
  box: "title",
  title: "Lisbon trip",
  explores: null,
  lastAt: "2026-11-22T00:00:00.000Z",
  items: [{ kind: "person", text: "Plan it" }, offer()],
  session: null,
  seen: null,
  ...over,
});

const drawn = (threads: Thread[]) =>
  mapBoxes({
    tree,
    threads: mapViews(threads, boxes, new Set()),
    previews: [],
    idOf: (i) => boxes[i]?.id ?? "",
    docs: [],
    docPath: "Map.md",
    links: false,
    unfolded: new Set(),
    laneOpen: new Set(),
    writable: true,
    docText: () => TEXT,
    sidesKept: new Map(),
    moved: {},
    drag: null,
    keepSides: () => undefined,
  });

const exploring = (items: Thread["items"] = []) =>
  thread({
    id: "t2",
    box: id("Where to stay"),
    explores: { thread: "t1", option: "alfama" },
    items,
  });

describe("threads on the map", () => {
  it("draws options as boxes under the box they're for", () => {
    const all = drawn([thread()]);
    const options = all.filter((b) => b.kind === "option");
    expect(options.map((b) => b.option?.title)).toEqual(["Alfama", "Baixa"]);
    const label = all.find((b) => b.id === options[0]?.parent);
    expect(label?.kind).toBe("thread");
    expect(label?.heading).toBe("Area");
    expect(label?.parent).toBe(id("Where to stay"));
    expect(threadIdOf(label?.thread?.id ?? "")).toBe("t1");
  });

  it("takes an added option off, and folds a skipped one", () => {
    const left = drawn([thread({ items: [offer({ added: ["alfama"], skipped: ["baixa"] })] })]);
    const options = left.filter((b) => b.kind === "option");
    expect(options).toHaveLength(1);
    expect(options[0]?.fold?.count).toBe(1);
  });

  it("hangs an exploration's narrower options off the option", () => {
    const narrower = offer({
      id: "narrow",
      choice: "Which part",
      within: "alfama",
      options: [
        { id: "castle", title: "Near the castle", text: "Castle views." },
        { id: "river", title: "By the river", text: "River views." },
      ],
    });
    const all = drawn([
      thread({ items: [offer({ explored: ["alfama"] })] }),
      exploring([narrower]),
    ]);
    const label = all.find((b) => b.id === all.find((o) => o.option?.id === "castle")?.parent);
    expect(label?.parent).toBe("o:alfama");
  });

  it("keeps two choices on one box apart", () => {
    const second = offer({
      id: "price",
      choice: "Price",
      options: [
        { id: "low", title: "Under €100", text: "Low." },
        { id: "high", title: "Over €200", text: "High." },
      ],
    });
    const all = drawn([thread({ items: [offer(), second] })]);
    expect(all.filter((b) => b.kind === "option")).toHaveLength(4);
  });

  it("counts a thread with nothing hanging off it on its box", () => {
    const all = drawn([thread({ box: id("When"), items: [{ kind: "agent", text: "May" }] })]);
    expect(all.find((b) => b.id === id("When"))?.chats).toHaveLength(1);
  });

  it("lists a thread on its own box and where it offered", () => {
    const t = thread();
    expect(threadsOn([t], boxes, id("Where to stay"))).toEqual([t]);
    expect(threadsOn([t], boxes, id("When"))).toEqual([]);
    expect(threadsOn([t], boxes, null)).toEqual([t]);
  });
});

describe("an exploration once its option is kept", () => {
  const KEPT = "# Trip\n\n## Where to stay\n\n### Alfama\n\n## When\n";
  const kept: Kept[] = nextBoxes(
    [],
    buildSectionTree(KEPT, { fileName: "Map.md" }).sections,
    (f) => f,
    () => `k${String(n++)}`,
  );
  const at = (name: string) => kept.find((b) => b.path.at(-1) === name)?.id ?? "";
  const narrower = offer({
    id: "narrow",
    box: at("Where to stay"),
    choice: "Which part",
    within: "alfama",
    options: [
      { id: "castle", title: "Near the castle", text: "Castle views." },
      { id: "river", title: "By the river", text: "River views." },
    ],
    added: ["castle"],
  });
  const setup = (added: string[]) => {
    const first = thread({
      items: [offer({ box: at("Where to stay"), added, explored: ["alfama"] })],
    });
    const explorer = thread({
      id: "t2",
      box: at("Where to stay"),
      explores: { thread: "t1", option: "alfama" },
      items: [narrower],
    });
    return { all: [first, explorer], explorer };
  };
  const narrowView = (threads: Thread[], on: Kept[]) =>
    mapViews(threads, on, new Set()).find((v) =>
      v.items.some((i) => i.kind === "options" && i.turn === "narrow"),
    );

  it("hangs the thread and what it found under the kept option", () => {
    const { all, explorer } = setup(["alfama"]);
    expect(threadBox(all, kept, explorer)).toBe(at("Alfama"));
    expect(narrowView(all, kept)?.section).toBe(at("Alfama"));
    expect(threadsOn(all, kept, at("Alfama"))).toContain(explorer);
  });

  it("leaves them on the box it was offered for while the option isn't kept", () => {
    const { all, explorer } = setup([]);
    expect(threadBox(all, kept, explorer)).toBe(at("Where to stay"));
    expect(narrowView(all, kept)?.section).toBe(at("Where to stay"));
  });

  it("falls back to that box when the kept option's box is deleted", () => {
    const { all, explorer } = setup(["alfama"]);
    const gone = kept.filter((b) => b.path.at(-1) !== "Alfama");
    expect(threadBox(all, gone, explorer)).toBe(at("Where to stay"));
    expect(narrowView(all, gone)?.section).toBe(at("Where to stay"));
  });
});

describe("options", () => {
  it("adds a box under the one it was offered for", () => {
    const r = addOption(TEXT, [thread()], boxes, "alfama");
    expect("text" in r && r.text).toMatch(/## Where to stay\n+### Alfama\n+Old lanes\.\n+## When/);
  });

  it("brings the option a narrower one is under, once", () => {
    const narrower = offer({
      id: "narrow",
      within: "alfama",
      options: [{ id: "castle", title: "Near the castle", text: "Castle views." }],
    });
    const threads = [thread(), exploring([narrower])];
    const r = addOption(TEXT, threads, boxes, "castle");
    const text = "text" in r ? r.text : "";
    expect(text).toMatch(/### Alfama\n+Old lanes\.\n+#### Near the castle\n+Castle views\./);
    expect([...addedWith(threads, "castle")].sort()).toEqual(["alfama", "castle"]);
    const again = addOption("# Trip\n\n## Where to stay\n\n### Alfama\n", threads, boxes, "castle");
    expect("text" in again && again.text.match(/Alfama/g)).toHaveLength(1);
  });

  it("holds an exploration off the map until its option is added", () => {
    expect(waitsOnOption([thread(), exploring()], exploring())).toBe(true);
    const added = [thread({ items: [offer({ added: ["alfama"] })] }), exploring()];
    expect(waitsOnOption(added, exploring())).toBe(false);
  });

  it("explores one option without the others", () => {
    const said = explorePrompt([thread()], "alfama") ?? "";
    expect(said).toContain("Old lanes.");
    expect(said).not.toContain("Flat streets.");
  });

  it("takes only text a box can hold", () => {
    expect(fitsInBox("- One\n- Two")).toBe(true);
    expect(fitsInBox("## A heading")).toBe(false);
    expect(fitsInBox("```\nnever closed")).toBe(false);
  });
});

describe("a map from before threads", () => {
  it("keeps everything, and its options reach the map", () => {
    const session = "6a1f3b52-5d1c-4a8e-9b0e-2f3c4d5e6f70";
    const now = withThreads(
      {
        text: TEXT,
        boxes,
        positions: { [id("Where to stay")]: { x: 4, y: 9 } },
        ink: [],
        session,
        seen: TEXT,
        chat: [
          { kind: "person", text: "Help me plan a trip to Lisbon" },
          {
            kind: "options",
            id: "set",
            box: id("Where to stay"),
            options: [
              { id: "alfama", name: "Alfama", text: "Old lanes.", used: false },
              { id: "baixa", name: "Baixa", text: "Flat streets.", used: true },
            ],
          },
          { kind: "agent", text: "Pick one." },
        ],
      },
      "2026-11-22T00:00:00.000Z",
    );
    expect(now.text).toBe(TEXT);
    expect(now.positions[id("Where to stay")]).toEqual({ x: 4, y: 9 });
    expect(now.threads[0]).toMatchObject({ session, seen: TEXT, box: "title" });
    expect(now.threads[0]?.items).toHaveLength(3);
    expect(now.threads[0]?.title).toBe("Trip");
    expect(now.open).toBe(now.threads[0]?.id);
    const options = drawn(now.threads).filter((b) => b.kind === "option");
    expect(options.map((b) => b.option?.title)).toEqual(["Alfama"]);
  });
});
