import { buildSectionTree } from "@anur/core";
import { describe, expect, it } from "vitest";
import type { ThreadView } from "../../../shared/ipc-contract.ts";
import { type MapInput, linksRoom, mapBoxes, runMark, sectionSize } from "./map-boxes.ts";

const PLAN = `# Launch Plan

We launch Tally to our beta list in March.

## Audience

Flatmates who split rent.

## Pricing

Free for up to 3 people.

## Risks

- Splitwise is free.
`;
const tree = buildSectionTree(PLAN, { fileName: "Launch Plan.md" });
const idOf = (index: number) => `s${String(index)}`;
const pricing = idOf(tree.sections.findIndex((s) => s.path.at(-1) === "Pricing"));

type Item = ThreadView["items"][number];
const thread = (id: string, path: string[], items: Item[]): ThreadView => ({
  id,
  section: "s",
  path,
  title: `Thread ${id}`,
  closed: false,
  busy: false,
  reads: [],
  items,
  options: [],
  tokens: null,
  purpose: null,
  agent: "claude-code",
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
const PRICING = ["Launch Plan", "Pricing"];

const boxes = (over: Partial<MapInput> = {}) =>
  mapBoxes({
    tree,
    threads: [],
    previews: [],
    idOf,
    docs: [],
    docPath: "Launch Plan.md",
    links: false,
    unfolded: new Set(),
    writable: true,
    docText: () => PLAN,
    sidesKept: new Map(),
    moved: {},
    drag: null,
    keepSides: () => undefined,
    ...over,
  });
const ids = (bs: { id: string }[]) => bs.map((b) => b.id).sort();

describe("the doc map's boxes", () => {
  it("draws one box per section, the title in the middle", () => {
    const bs = boxes();
    expect(bs.every((b) => b.kind === "section")).toBe(true);
    expect(bs).toHaveLength(tree.sections.length);
    expect(bs.find((b) => b.parent === null)?.side).toBe(0);
    expect(bs.filter((b) => b.parent !== null).every((b) => b.side !== 0)).toBe(true);
  });

  it("hangs a thread's open options off its label on their section", () => {
    const bs = boxes({ threads: [thread("a", PRICING, [options(["x", "y", "z"])])] });
    expect(bs.find((b) => b.id === "t:a")?.kind).toBe("thread");
    const opts = bs.filter((b) => b.kind === "option");
    expect(ids(opts)).toEqual(["o:x", "o:y", "o:z"]);
    expect(opts.every((o) => o.parent === "t:a")).toBe(true);
    expect(bs.find((b) => b.id === "t:a")?.parent).toBe(pricing);
  });

  it("never draws tasks waiting to be kept: a chat's or a /plan's land (2026-12-17)", () => {
    const tasks = options(["x", "y"], { several: true });
    if (tasks.kind !== "options") throw new Error("not options");
    const asTasks = { ...tasks, options: tasks.options.map((o) => ({ ...o, task: true })) };
    const chat = boxes({ threads: [thread("a", PRICING, [asTasks])] });
    expect(chat.filter((b) => b.kind === "option")).toEqual([]);
    const plan = boxes({ threads: [{ ...thread("b", PRICING, [tasks]), plans: true }] });
    expect(plan.filter((b) => b.kind === "option")).toEqual([]);
    // Ideas still wait for Keep.
    const ideas = boxes({ threads: [thread("c", PRICING, [tasks])] });
    expect(ids(ideas.filter((b) => b.kind === "option"))).toEqual(["o:x", "o:y"]);
  });

  it("hangs a thread exploring an option off the heading it became once used", () => {
    const text = PLAN.replace(
      "Free for up to 3 people.\n",
      "Free for up to 3 people.\n\n### Option x\n\nPicked.\n",
    );
    const used = buildSectionTree(text, { fileName: "Launch Plan.md" });
    const heading = used.sections.findIndex((x) => x.path.at(-1) === "Option x");
    const bs = boxes({
      tree: used,
      docText: () => text,
      threads: [
        thread("a", PRICING, [options(["x", "y"], { used: "x" })]),
        {
          ...thread("b", PRICING, [options(["p", "q"])]),
          explores: { thread: "a", option: "x" },
        },
      ],
    });
    expect(bs.find((b) => b.id === "t:b")?.parent).toBe(idOf(heading));
  });

  it("makes room for the spinner on an option being explored, and only then", () => {
    const exploring = (busy: boolean) =>
      boxes({
        threads: [{ ...thread("a", PRICING, [options(["x", "y"], { explored: ["x"] })]), busy }],
      });
    const now = exploring(true);
    const idle = exploring(false);
    const w = (bs: typeof now, id: string) => bs.find((b) => b.id === id)?.w ?? 0;
    expect(now.find((b) => b.id === "o:x")?.exploring).toBe(true);
    expect(w(now, "o:x") - w(idle, "o:x")).toBe(20);
    expect(w(now, "o:y")).toBe(w(idle, "o:y"));
  });

  it("spins in the section's box for a chat's whole run, its parts drawn or not", () => {
    const run = (items: Item[]) =>
      boxes({ threads: [{ ...thread("a", PRICING, items), busy: true }] });
    for (const bs of [run([]), run([options(["x", "y"], { several: true })])]) {
      expect(bs.find((b) => b.id === pricing)?.working).toBe(true);
      expect(bs.some((b) => b.spins)).toBe(false);
    }
    const idle = boxes({ threads: [thread("a", PRICING, [options(["x", "y"])])] });
    expect(idle.find((b) => b.id === pricing)?.working).toBeUndefined();
  });

  it("folds the options passed over once one is used, and opens the fold on request", () => {
    // x used, w added beside it: both are in the doc, so only y and z fold.
    const used = thread("a", PRICING, [options(["w", "x", "y", "z"], { used: "x", added: ["w"] })]);
    const folded = boxes({ threads: [used] });
    const fold = folded.find((b) => b.fold);
    expect(fold?.heading).toBe("2 not picked");
    expect(folded.some((b) => b.id === "o:w" || b.id === "o:x")).toBe(false);
    expect(folded.some((b) => b.id === "o:y")).toBe(false);
    const open = boxes({ threads: [used], unfolded: new Set([fold?.id ?? ""]) });
    const shown = open.filter((b) => b.notPicked);
    expect(ids(shown)).toEqual(["o:y", "o:z"]);
  });

  it("leaves a choice dropped while still open off the map, no chip to bring it back", () => {
    const open = thread("a", PRICING, [options(["x", "y", "z"], { skipped: ["y", "z"] })]);
    const bs = boxes({ threads: [open] });
    expect(ids(bs.filter((b) => b.kind === "option"))).toEqual(["o:x"]);
    expect(bs.some((b) => b.fold)).toBe(false);
  });

  it("tells each folded option's why, and who set it aside when (31.2)", () => {
    const set = options(["x", "y", "z"], {
      used: "x",
      skipped: ["z"],
      decided: {
        x: { at: "2026-12-03T10:00:00Z", by: null },
        z: { at: "2026-12-02T10:00:00Z", by: "Duy" },
      },
    });
    const bs = boxes({ threads: [thread("a", PRICING, [set])] });
    expect(bs.find((b) => b.fold)?.fold?.items).toEqual([
      { title: "Option y", why: null, note: "Not picked: “Option x” kept, by you, 3 Dec" },
      { title: "Option z", why: null, note: "Dropped, by Duy, 2 Dec" },
    ]);
  });

  it("shows parts not yet kept or dropped, and a chat with none left goes to its box's chats", () => {
    const parts = thread("a", PRICING, [
      options(["p", "q", "r"], { several: true, added: ["p"], skipped: ["q"] }),
    ]);
    const bs = boxes({ threads: [parts] });
    expect(ids(bs.filter((b) => b.several))).toEqual(["o:r"]);
    expect(bs.some((b) => b.fold)).toBe(false);
    const done = thread("a", PRICING, [
      options(["p", "q"], { several: true, added: ["p"], skipped: ["q"] }),
    ]);
    const after = boxes({ threads: [done] });
    expect(after.some((b) => b.kind === "thread")).toBe(false);
    expect(after.find((b) => b.kind === "section" && b.chats?.length)?.chats?.[0]?.id).toBe("a");
  });

  it("draws a task a chat proposed for another box under that box, not under the chat (2026-12-12)", () => {
    const audience = ["Launch Plan", "Audience"];
    const task = options(["t"], { several: true, box: PRICING });
    const own = options(["u"], { several: true });
    const bs = boxes({ threads: [thread("a", audience, [task, own])] });
    const at = bs.find((b) => b.id === "o:t");
    expect(at?.parent).toBe(pricing);
    // Kept, it goes under Pricing: the box it's drawn with is Pricing's.
    expect(at?.index).toBe(tree.sections.findIndex((s) => s.path.at(-1) === "Pricing"));
    // The chat's own idea still hangs off the chat's label on Audience.
    expect(bs.find((b) => b.id === "o:u")?.parent).toBe("t:a");
  });

  it("lets parts asked again, as a rethink, replace the earlier parts", () => {
    const rethink = thread("a", PRICING, [
      options(["p", "q"], { several: true }),
      options(["r", "s"], { several: true }),
    ]);
    expect(ids(boxes({ threads: [rethink] }).filter((b) => b.several))).toEqual(["o:r", "o:s"]);
  });

  it("keeps parts with different names side by side", () => {
    const two = thread("a", PRICING, [
      options(["p", "q"], { several: true, heading: "Channels" }),
      options(["r", "s"], { several: true, heading: "Partners" }),
    ]);
    expect(ids(boxes({ threads: [two] }).filter((b) => b.several))).toEqual([
      "o:p",
      "o:q",
      "o:r",
      "o:s",
    ]);
  });

  it("counts a thread with nothing drawn off it on its section instead", () => {
    const bs = boxes({ threads: [thread("a", PRICING, [])] });
    expect(bs.some((b) => b.id === "t:a")).toBe(false);
    expect(bs.find((b) => b.id === pricing)?.chats?.map((t) => t.id)).toEqual(["a"]);
  });

  it("spins a box while its Check or Execute runs, as for any chat at work on it", () => {
    const running = {
      ...thread("r1", PRICING, []),
      busy: true,
      purpose: "check" as const,
      action: { state: "running" as const, detail: "", ask: null },
    };
    const bs = boxes({ threads: [running] });
    expect(bs.find((b) => b.id === pricing)?.working).toBe(true);
  });

  it("draws no numbered steps from older chats, and a section's own run as one mark (31.12)", () => {
    const step: Item = {
      kind: "proposed-action",
      id: "one",
      title: "Do one",
      what: "one",
      path: null,
      run: "r1",
    };
    const ran = {
      ...thread("r1", PRICING, []),
      purpose: "build" as const,
      action: { state: "running" as const, detail: "", ask: null },
    };
    const own = {
      ...thread("r2", PRICING, []),
      purpose: "build" as const,
      action: { state: "done" as const, detail: "", ask: null },
    };
    const bs = boxes({ threads: [thread("a", PRICING, [step]), ran, own] });
    expect(bs.some((b) => b.id.startsWith("a:") || b.id.startsWith("k:steps:"))).toBe(false);
    expect(bs.find((b) => b.id === pricing)?.run).toMatchObject({
      state: "done",
      purpose: "build",
    });
    expect(bs.some((b) => b.id === "t:r1" || b.id === "t:r2")).toBe(false);
  });

  it("moves a section by its offset from the layout, its choices with it", () => {
    const threads = [thread("a", PRICING, [options(["x"])])];
    const before = boxes({ threads });
    const was = before.find((b) => b.id === pricing);
    const opt = before.find((b) => b.id === "o:x");
    const after = boxes({ threads, moved: { [pricing]: { x: 120, y: 40 } } });
    const now = after.find((b) => b.id === pricing);
    expect(now).toMatchObject({ x: (was?.x ?? 0) + 120, y: (was?.y ?? 0) + 40, shifted: true });
    const moved = after.find((b) => b.id === "o:x");
    expect(moved?.x).toBeCloseTo((opt?.x ?? 0) + 120);
    expect(moved?.y).toBeCloseTo((opt?.y ?? 0) + 40);
  });

  it("hands back each branch's side, so the next layout keeps it", () => {
    let kept: Map<string, -1 | 1> | null = null;
    boxes({
      keepSides: (s) => {
        kept = s;
      },
    });
    expect(kept).not.toBeNull();
  });
});

describe("text headings and folding", () => {
  // A first branch much taller than the rest: folding or shrinking it would even
  // the sides out differently if they were worked out again.
  const PARTY = [
    "# Party",
    "## Food",
    ...["Drinks", "Mains", "Sweets", "Snacks", "Bar", "Brunch"].flatMap((h) => [
      `### ${h}`,
      ...["One", "Two", "Three"].map((k) => `#### ${h} ${k}`),
    ]),
    "## Games",
    "## Music",
    "## Decor",
    "## Venue",
  ].join("\n\n");
  const party = buildSectionTree(PARTY, { fileName: "Party.md" });
  const draw = (folded: Set<string> = new Set()) =>
    mapBoxes({
      tree: party,
      threads: [],
      previews: [],
      idOf,
      docs: [],
      docPath: "Party.md",
      links: false,
      unfolded: new Set(),
      writable: true,
      docText: () => PARTY,
      sidesKept: new Map(),
      moved: {},
      drag: null,
      keepSides: () => undefined,
      folded,
    });
  const named = (all: ReturnType<typeof draw>, name: string) => all.find((b) => b.heading === name);
  const food = idOf(party.sections.findIndex((s) => s.path.at(-1) === "Food"));

  it("draws the title and first-level sections as boxes, deeper headings as pills", () => {
    const all = draw();
    expect(named(all, "Party")?.pill).toBeUndefined();
    expect(named(all, "Food")?.pill).toBeUndefined();
    expect(named(all, "Drinks")?.pill).toBe(true);
    expect(named(all, "Drinks One")?.pill).toBe(true);
    expect(named(all, "Drinks")?.textual).toBeUndefined();
    expect(named(all, "Drinks One")?.h).toBe(26);
  });

  it("hides what's under a folded branch, and counts those right under it", () => {
    const all = draw(new Set([food]));
    // Six headings sit right under Food; the eighteen under those aren't counted.
    expect(named(all, "Food")?.branch).toEqual({ folded: true, hidden: 6 });
    expect(named(all, "Drinks")).toBeUndefined();
    expect(named(draw(), "Food")?.branch).toEqual({ folded: false, hidden: 6 });
  });

  it("keeps every branch on its side whether text, folded or not", () => {
    const sides = (all: ReturnType<typeof draw>) =>
      ["Food", "Games", "Music", "Decor", "Venue"].map((h) => named(all, h)?.side);
    const open = sides(draw());
    expect(sides(draw(new Set([food])))).toEqual(open);
    // Food alone fills one side; the rest go to the other.
    expect(open).toEqual([1, -1, -1, -1, -1]);
  });
});

describe("folding a thread's options", () => {
  it("folds the options off a thread's line and counts them", () => {
    const t = thread("t1", PRICING, [options(["a", "b", "c"])]);
    const open = boxes({ threads: [t] });
    const label = open.find((b) => b.kind === "thread");
    expect(label?.branch).toEqual({ folded: false, hidden: 3 });
    // Options are pills, like headings below the first level.
    expect(open.filter((b) => b.kind === "option").every((b) => b.pill && b.h === 26)).toBe(true);
    const shut = boxes({ threads: [t], folded: new Set([label?.id ?? ""]) });
    expect(shut.filter((b) => b.kind === "option")).toHaveLength(0);
    expect(shut.find((b) => b.id === label?.id)?.branch).toEqual({ folded: true, hidden: 3 });
  });
});

describe("a named choice once some of it is kept", () => {
  it("hangs the rest under the section it made, not under a second label of the same name", () => {
    const text = `${PLAN}\n### Extra awards\n\n#### Kids' pick\n`;
    const t2 = buildSectionTree(text, { fileName: "Launch Plan.md" });
    const risks = ["Launch Plan", "Risks"];
    const awards = t2.sections.findIndex((s) => s.path.at(-1) === "Extra awards");
    const t = thread("t1", risks, [
      options(["kids", "home", "pair"], {
        heading: "Extra awards",
        several: true,
        added: ["kids"],
      }),
    ]);
    const all = boxes({ tree: t2, docText: () => text, threads: [t] });
    const left = all.filter((b) => b.kind === "option");
    expect(left.map((b) => b.option?.id)).toEqual(["home", "pair"]);
    expect(left.every((b) => b.parent === idOf(awards))).toBe(true);
    expect(all.filter((b) => b.kind === "thread" && b.heading === "Extra awards")).toHaveLength(0);
  });
});

describe("a heading's status and owner", () => {
  it("carries its marks and makes room for them beside its name", () => {
    const plain = boxes().find((b) => b.id === pricing);
    const owned = boxes({ marks: { [pricing]: { owner: "harshit" } } }).find(
      (b) => b.id === pricing,
    );
    const marked = boxes({ marks: { [pricing]: { status: "done", owner: "harshit" } } }).find(
      (b) => b.id === pricing,
    );
    expect(marked?.marks).toEqual({ status: "done", owner: "harshit" });
    // The owner's 16px initials, with the 8px gap before it.
    expect((owned?.w ?? 0) - (plain?.w ?? 0)).toBe(24);
    // A task's box is a task's shape, so its room is read against the same task without an owner.
    const task = boxes({ marks: { [pricing]: { status: "done" } } }).find((b) => b.id === pricing);
    expect((marked?.w ?? 0) - (task?.w ?? 0)).toBe(24);
  });

  it("draws a task on the first level as the pill a deeper task is, with no link mark", () => {
    const text = `${PLAN}\n## Ship it\n\nOn [the site](https://example.com).\n\n### Write the post\n`;
    const t2 = buildSectionTree(text, { fileName: "Launch Plan.md" });
    const at = (name: string) => idOf(t2.sections.findIndex((s) => s.path.at(-1) === name));
    const all = boxes({
      tree: t2,
      docText: () => text,
      marks: {
        [at("Ship it")]: { status: "pending" },
        [at("Write the post")]: { status: "pending" },
      },
    });
    const top = all.find((b) => b.id === at("Ship it"));
    const deep = all.find((b) => b.id === at("Write the post"));
    expect(top?.pill).toBe(true);
    expect(top?.h).toBe(deep?.h);
    // Its links are still its text's; the map draws no mark for them.
    expect(top?.webLinks).toHaveLength(1);
    const section = boxes({ tree: t2, docText: () => text }).find((b) => b.id === at("Ship it"));
    expect(section?.pill).toBeFalsy();
  });

  it("draws a box with links no wider: they're chips in its card (2026-12-17)", () => {
    const text = PLAN.replace(
      "Free for up to 3 people.\n",
      "Free for up to 3 people.\n\n[Splitwise pricing](https://www.splitwise.com/pro)\n",
    );
    const linked = buildSectionTree(text, { fileName: "Launch Plan.md" });
    const plain = boxes().find((b) => b.id === pricing);
    const withLink = boxes({ tree: linked, docText: () => text }).find((b) => b.id === pricing);
    expect(withLink?.webLinks).toEqual([
      { label: "Splitwise pricing", url: "https://www.splitwise.com/pro" },
    ]);
    expect(withLink?.w).toBe(plain?.w);
  });

  it("makes room for a priority flag after its name", () => {
    const plain = boxes().find((b) => b.id === pricing);
    const marked = boxes({ marks: { [pricing]: { priority: "high" } } }).find(
      (b) => b.id === pricing,
    );
    expect(marked?.marks).toEqual({ priority: "high" });
    // A 16px flag with the 8px gap before it.
    expect((marked?.w ?? 0) - (plain?.w ?? 0)).toBe(24);
  });

  it("never marks the title", () => {
    const title = idOf(0);
    const all = boxes({ marks: { [title]: { status: "blocked" } } });
    expect(all.find((b) => b.id === title)?.marks).toBeUndefined();
  });
});

describe("a map focused on one branch", () => {
  const DEEP = `# Launch Plan

## Product

### Onboarding

#### Sign-up flow

### Pricing

## Marketing

### Website
`;
  const deep = buildSectionTree(DEEP, { fileName: "Launch Plan.md" });
  const at = (name: string) => deep.sections.findIndex((s) => s.path.at(-1) === name);
  const focused = (name: string | null) =>
    boxes({ tree: deep, docText: () => DEEP, focus: name === null ? null : at(name) });

  it("draws only the branch, its top as the centre", () => {
    const shown = focused("Product");
    expect(shown.map((b) => b.heading).sort()).toEqual(
      ["Onboarding", "Pricing", "Product", "Sign-up flow"].sort(),
    );
    expect(shown.find((b) => b.heading === "Product")?.side).toBe(0);
    expect(shown.find((b) => b.heading === "Product")?.parent ?? null).toBeNull();
  });

  it("draws each box in the branch in the shape it has on the whole map", () => {
    const shown = focused("Product");
    const whole = focused(null);
    for (const name of ["Onboarding", "Pricing", "Sign-up flow"])
      expect(shown.find((b) => b.heading === name)?.pill).toBe(
        whole.find((b) => b.heading === name)?.pill,
      );
    expect(shown.find((b) => b.heading === "Onboarding")?.pill).toBe(true);
  });

  it("keeps the branch's top a box, however deep it is", () => {
    const shown = focused("Onboarding");
    expect(shown.find((b) => b.heading === "Onboarding")?.pill).toBeFalsy();
    expect(shown.find((b) => b.heading === "Sign-up flow")?.pill).toBe(true);
  });

  it("draws a heading with nothing under it alone", () => {
    expect(focused("Sign-up flow").map((b) => b.heading)).toEqual(["Sign-up flow"]);
  });

  it("draws the whole map with no focus", () => {
    expect(focused(null)).toHaveLength(deep.sections.length);
  });
});

describe("room for a box's link count (2026-12-12)", () => {
  it("is the count's own width, not a fixed 52px that left the name a gap", () => {
    expect(linksRoom(0)).toBe(0);
    // "↗ 3" with its padding and the gap before it: well under the old 52.
    expect(linksRoom(3)).toBeLessThan(44);
    expect(linksRoom(3)).toBeGreaterThan(28);
    // More digits take more room.
    expect(linksRoom(12)).toBeGreaterThan(linksRoom(3));
  });

  it("widens a box by just that", () => {
    const plain = sectionSize("Sources", null, "", 0).w;
    expect(sectionSize("Sources", null, "", 3).w - plain).toBe(linksRoom(3));
  });
});

describe("a box's run mark (one definition, 2026-12-19)", () => {
  const box = (purpose: "build" | "check", state: "needs" | "done", outcome: boolean, issues = 0) =>
    ({
      state,
      purpose,
      issues,
      thread: { action: outcome ? { outcome: { kind: "needs_you" } } : {} },
    }) as unknown as Parameters<typeof runMark>[0];

  it("shows none for an Execute that ended, its status says it; one asking mid-run keeps it", () => {
    expect(runMark(box("build", "needs", true))).toBe(false);
    expect(runMark(box("build", "done", true))).toBe(false);
    expect(runMark(box("build", "needs", false))).toBe(true);
  });

  it("keeps a Fact-check's, waiting or with problems open", () => {
    expect(runMark(box("check", "needs", false))).toBe(true);
    expect(runMark(box("check", "done", true, 2))).toBe(true);
    expect(runMark(box("check", "done", true, 0))).toBe(false);
  });
});
