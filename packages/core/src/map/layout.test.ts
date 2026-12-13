import { describe, expect, it } from "vitest";
import { boxSize, keptSides, mindLayout, type MapNode } from "./layout.ts";

const box = (id: string, parent: string | null, h = 40): MapNode => ({ id, parent, w: 160, h });

describe("boxSize", () => {
  it("grows with the text, within bounds, and never from the screen", () => {
    expect(boxSize("Problem", "").w).toBe(110);
    expect(boxSize("A very long heading that goes on and on and on", "").w).toBe(260);
    expect(boxSize("Retry timing", "Retry after 1, 3 and 7 days.").h).toBeGreaterThan(
      boxSize("Retry timing", "").h,
    );
  });
});

describe("the mind map", () => {
  it("keeps plain boxes 8 apart, and a branch with children 20 from its neighbours", () => {
    // Right side only: one section, so the title's children all sit on one side.
    const placed = mindLayout([
      box("t", null),
      box("s", "t"),
      box("a", "s"),
      box("b", "s"),
      box("c", "s"),
      box("c1", "c"),
      box("c2", "c"),
      box("d", "s"),
    ]);
    const edge = (id: string, end: "top" | "bottom") => {
      const p = placed.get(id);
      if (!p) throw new Error(id);
      return end === "top" ? p.y - p.h / 2 : p.y + p.h / 2;
    };
    const span = (id: string) => {
      const kids = ["c1", "c2"].map((k) => placed.get(k));
      return id === "c" ? Math.min(...kids.map((k) => (k ? k.y - k.h / 2 : 0))) : edge(id, "top");
    };
    // a and b: two plain boxes.
    expect(edge("b", "top") - edge("a", "bottom")).toBe(8);
    // b and c: c is a branch, so its children's column starts 20 below b.
    expect(span("c") - edge("b", "bottom")).toBe(20);
  });

  it("sits a node that asks for it nearer its parent, with all under it, its siblings unmoved", () => {
    const nodes: MapNode[] = [
      { id: "t", parent: null, w: 100, h: 40 },
      { id: "s", parent: "t", w: 100, h: 40 },
      { id: "chat", parent: "s", w: 80, h: 36, closer: 12 },
      { id: "sub", parent: "s", w: 100, h: 40 },
      { id: "idea", parent: "chat", w: 90, h: 30 },
    ];
    const at = mindLayout(nodes);
    const edge = (id: string) => {
      const p = at.get(id);
      return p ? p.x - p.w / 2 : NaN;
    };
    const s = at.get("s");
    const sRight = s ? s.x + s.w / 2 : NaN;
    expect(edge("sub") - sRight).toBe(52);
    expect(edge("chat") - sRight).toBe(40);
    // What hangs off it keeps its own gap, from where it now is.
    const chat = at.get("chat");
    expect(edge("idea") - (chat ? chat.x + chat.w / 2 : NaN)).toBe(52);
  });

  it("puts the title in the middle and splits its sections right and left", () => {
    const placed = mindLayout([
      box("t", null),
      box("a", "t"),
      box("b", "t"),
      box("c", "t"),
      box("d", "t"),
      box("a1", "a"),
    ]);
    expect(placed.get("t")).toMatchObject({ x: 0, y: 0, side: 0 });
    expect(["a", "b"].map((id) => placed.get(id)?.side)).toEqual([1, 1]);
    expect(["c", "d"].map((id) => placed.get(id)?.side)).toEqual([-1, -1]);
    // Read clockwise: the right side top down, the left bottom up; a child sits further out.
    expect(placed.get("a")?.y ?? 0).toBeLessThan(placed.get("b")?.y ?? 0);
    expect(placed.get("d")?.y ?? 0).toBeLessThan(placed.get("c")?.y ?? 0);
    expect(placed.get("a1")?.x ?? 0).toBeGreaterThan(placed.get("a")?.x ?? 0);
    expect(placed.get("a1")?.y).toBe(placed.get("a")?.y);
  });

  it("puts one of two sections on each side, even when the first is the smaller (Duy's sprint map)", () => {
    // Before, the right took sections until it held half the height: a small
    // first section left room, so the second went right too and the left was empty.
    const placed = mindLayout([
      box("t", null),
      box("a", "t"),
      ...["a1", "a2"].map((id) => box(id, "a")),
      box("b", "t"),
      ...["b1", "b2", "b3"].map((id) => box(id, "b")),
    ]);
    expect(["a", "b"].map((id) => placed.get(id)?.side)).toEqual([1, -1]);
  });

  it("cuts the page where the two sides' heights come closest", () => {
    // Heights 40, 40, 200: the big one alone on the left, not two right and none left.
    const placed = mindLayout([box("t", null), box("a", "t"), box("b", "t"), box("c", "t", 200)]);
    expect(["a", "b", "c"].map((id) => placed.get(id)?.side)).toEqual([1, 1, -1]);
    // Heights 200, 40, 40: the big one alone on the right.
    const flipped = mindLayout([box("t", null), box("a", "t", 200), box("b", "t"), box("c", "t")]);
    expect(["a", "b", "c"].map((id) => flipped.get(id)?.side)).toEqual([1, -1, -1]);
  });

  it("keeps a lone section on the right", () => {
    const placed = mindLayout([box("t", null), box("a", "t")]);
    expect(placed.get("a")).toMatchObject({ side: 1, y: 0 });
  });
});

describe("the mind map's sides", () => {
  it("keeps each box on the side it had when another is added", () => {
    const first = mindLayout([box("t", null), box("a", "t"), box("b", "t")]);
    const kept = new Map(
      ["a", "b"].map((id) => [id, (first.get(id)?.side ?? 1) as -1 | 1] as const),
    );
    const next = mindLayout([box("t", null), box("a", "t"), box("b", "t"), box("c", "t")], kept);
    expect(["a", "b"].map((id) => next.get(id)?.side)).toEqual(
      ["a", "b"].map((id) => kept.get(id)),
    );
    // The new box takes the side of the one before it on the page.
    expect(next.get("c")?.side).toBe(kept.get("b"));
  });

  it("splits both sides again when it knows the side of fewer than half (Priyanka's one-sided map)", () => {
    const nodes = [box("t", null), ...["a", "b", "c", "d", "e"].map((id) => box(id, "t"))];
    // Only the first remembered: before, the rest followed it, all five on the right.
    const placed = mindLayout(nodes, new Map([["a", 1]]));
    const sides = ["a", "b", "c", "d", "e"].map((id) => placed.get(id)?.side);
    expect(sides.filter((x) => x === 1)).toHaveLength(3);
    expect(sides.filter((x) => x === -1)).toHaveLength(2);
  });

  it("still keeps sides it mostly knows, a new one beside the one before it", () => {
    const nodes = [box("t", null), ...["a", "b", "c", "d"].map((id) => box(id, "t"))];
    const placed = mindLayout(
      nodes,
      new Map<string, -1 | 1>([
        ["a", 1],
        ["b", -1],
        ["c", -1],
      ]),
    );
    expect(["a", "b", "c", "d"].map((id) => placed.get(id)?.side)).toEqual([1, -1, -1, -1]);
  });
});

describe("sides kept when a box changes hands (30.35)", () => {
  it("gives a new section the side its boxes had, so Use doesn't swap the map round", () => {
    // Before Use: a Build's choices hang off its label, one of them explored,
    // with the explore thread's narrower choices off that one: all one branch.
    const before = [
      box("title", null),
      box("d:build", "title"),
      box("o:3days", "d:build"),
      box("o:24h", "d:build"),
      box("t:explore", "o:3days"),
      box("o:12h", "t:explore", 60),
      box("o:6h", "t:explore", 60),
      box("o:probe", "t:explore", 60),
    ];
    const first = mindLayout(before);
    const seen = new Map(
      [...first].flatMap(([id, p]) => (p.side === 0 ? [] : [[id, p.side] as const])),
    );
    // The map's fold of a set's choices is named for its first: it stands where that one stood.
    seen.set("f:3days", seen.get("o:3days") ?? 1);
    const was = first.get("o:12h")?.side;
    // After Use: the choices hang off a new section, the rest fold, and the
    // explore thread becomes a branch of its own.
    const after = [
      box("title", null),
      box("t:explore", "title"),
      box("o:12h", "t:explore", 60),
      box("o:6h", "t:explore", 60),
      box("o:probe", "t:explore", 60),
      box("s:window", "title"),
      box("f:3days", "s:window"),
    ];
    // Even keeping only the title's own children, the new section takes the
    // side of the one before it on the page, so it can't swap over.
    const onlyOwn = new Map(
      [...seen].filter(([id]) => after.some((n) => n.id === id && n.parent === "title")),
    );
    expect(mindLayout(after, onlyOwn).get("s:window")?.side).toBe(first.get("o:3days")?.side);
    // Kept from the boxes under each branch, nothing moves sides.
    const second = mindLayout(after, keptSides(after, seen));
    expect(second.get("s:window")?.side).toBe(first.get("o:3days")?.side);
    expect(second.get("o:12h")?.side).toBe(was);
  });

  it("leaves a box with nothing seen before to the lighter side, and keeps nothing on a first map", () => {
    const nodes = [box("title", null), box("a", "title"), box("b", "title")];
    expect(keptSides(nodes, new Map()).size).toBe(0);
    expect(keptSides(nodes, new Map([["a", 1]])).has("b")).toBe(false);
  });
});

describe("lines between a box and its text children", () => {
  it("runs straight to a lone text child: its underline is level with the box's middle", () => {
    const placed = mindLayout([
      { id: "t", parent: null, w: 100, h: 36 },
      { id: "a", parent: "t", w: 80, h: 36 },
      { id: "b", parent: "a", w: 60, h: 26, line: 12.45 },
      { id: "c", parent: "b", w: 60, h: 26, line: 12.45 },
    ]);
    const a = placed.get("a");
    const b = placed.get("b");
    const c = placed.get("c");
    // The box's line leaves its middle; the text child's underline meets it there.
    expect((b?.y ?? 0) + 12.45).toBeCloseTo(a?.y ?? 0, 6);
    // Text under text: underline to underline, level too.
    expect(c?.y).toBeCloseTo(b?.y ?? 0, 6);
  });
});
