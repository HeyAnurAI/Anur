import { describe, expect, it } from "vitest";
import { type MapNode, type Placed, mindLayout } from "./layout.ts";

/** A small seeded random, so a failing map can be found again. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** A random map: a title and up to `n` boxes under random parents, of random sizes. */
function randomMap(seed: number, n = 24): MapNode[] {
  const r = rng(seed);
  const nodes: MapNode[] = [{ id: "t", parent: null, w: 200, h: 44 }];
  const count = 1 + Math.floor(r() * n);
  for (let i = 0; i < count; i++) {
    const parent = nodes[Math.floor(r() * nodes.length)]?.id ?? "t";
    nodes.push({
      id: `n${String(i)}`,
      parent,
      w: 150 + Math.floor(r() * 130),
      h: 36 + Math.floor(r() * 3) * 22,
    });
  }
  return nodes;
}

const overlap = (a: Placed, b: Placed) =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 0.5 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 - 0.5;

const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1);

describe("the map's layout, on any map", () => {
  it("never puts one box over another", () => {
    for (const seed of SEEDS) {
      const placed = [...mindLayout(randomMap(seed)).values()];
      for (let i = 0; i < placed.length; i++)
        for (let j = i + 1; j < placed.length; j++) {
          const a = placed[i];
          const b = placed[j];
          if (a && b && overlap(a, b))
            throw new Error(`seed ${String(seed)}: ${a.id} over ${b.id}`);
        }
    }
  });

  it("centres each parent on its children, which read top down in order", () => {
    for (const seed of SEEDS) {
      const nodes = randomMap(seed);
      const placed = mindLayout(nodes);
      for (const p of nodes) {
        if (p.parent === null) continue;
        const kids = nodes.filter((n) => n.parent === p.id).map((n) => placed.get(n.id));
        const at = placed.get(p.id);
        const first = kids[0];
        const last = kids.at(-1);
        if (!at || !first || !last) continue;
        const where = `seed ${String(seed)}: ${p.id}`;
        if (kids.length === 1) expect(first.y, where).toBeCloseTo(at.y, 6);
        else {
          expect(at.y, where).toBeGreaterThan(first.y);
          expect(at.y, where).toBeLessThan(last.y);
        }
        for (let i = 1; i < kids.length; i++)
          expect(kids[i]?.y ?? 0, where).toBeGreaterThan(kids[i - 1]?.y ?? 0);
      }
    }
  });

  it("never moves the other side of the title when a section is added", () => {
    for (const seed of SEEDS) {
      const nodes = randomMap(seed);
      const r = rng(seed * 7);
      const parent = nodes[Math.floor(r() * nodes.length)]?.id ?? "t";
      const before = mindLayout(nodes);
      const sides = new Map(
        [...before].filter(([, p]) => p.side !== 0).map(([id, p]) => [id, p.side as -1 | 1]),
      );
      const after = mindLayout([...nodes, { id: "new", parent, w: 180, h: 36 }], sides);
      const made = after.get("new");
      if (!made) throw new Error("not placed");
      for (const [id, was] of before) {
        const now = after.get(id);
        if (!now || was.side === 0 || was.side === made.side) continue;
        expect([now.x, now.y], `seed ${String(seed)}: ${id} moved`).toEqual([was.x, was.y]);
      }
    }
  });

  it("reads clockwise as the page: right side top down, then left side bottom up", () => {
    for (const seed of SEEDS) {
      const nodes = randomMap(seed);
      const placed = mindLayout(nodes);
      const kids = nodes.filter((n) => n.parent === "t").map((n) => placed.get(n.id));
      const right = kids.filter((p) => p?.side === 1).sort((a, b) => (a?.y ?? 0) - (b?.y ?? 0));
      const left = kids.filter((p) => p?.side === -1).sort((a, b) => (b?.y ?? 0) - (a?.y ?? 0));
      expect(
        [...right, ...left].map((p) => p?.id),
        `seed ${String(seed)}`,
      ).toEqual(kids.map((p) => p?.id));
    }
  });

  it("never changes a section's side when one is added, and gives the new one its page neighbour's", () => {
    for (const seed of SEEDS) {
      const nodes = randomMap(seed);
      const before = mindLayout(nodes);
      const kept = new Map(
        [...before].filter(([, p]) => p.side !== 0).map(([id, p]) => [id, p.side as -1 | 1]),
      );
      const kids = nodes.filter((n) => n.parent === "t");
      const at = Math.floor(rng(seed * 3)() * (kids.length + 1));
      const made: MapNode = { id: "new", parent: "t", w: 180, h: 36 };
      const withNew = [...nodes];
      // Into the page after the title's `at`-th section (first, when 0).
      const anchor = at === 0 ? null : kids[at - 1];
      withNew.splice(anchor ? withNew.indexOf(anchor) + 1 : 1, 0, made);
      const after = mindLayout(withNew, kept);
      for (const k of kids)
        expect(after.get(k.id)?.side, `seed ${String(seed)}`).toBe(kept.get(k.id));
      expect(after.get("new")?.side, `seed ${String(seed)}`).toBe(anchor ? kept.get(anchor.id) : 1);
    }
  });

  it("gives the same tree the same picture every time", () => {
    for (const seed of SEEDS.slice(0, 50)) {
      const nodes = randomMap(seed);
      expect([...mindLayout(nodes)]).toEqual([...mindLayout(nodes)]);
    }
  });
});
