import { describe, expect, it } from "vitest";
import { landingAt } from "./map-landing.ts";

const box = (
  id: string,
  index: number,
  x: number,
  y: number,
  side: number,
  parent: string | null = "t",
) => ({ id, kind: "section", index, parent, side, x, y, w: 100, h: 40 });
// Clockwise, as the page reads: Growth, Pricing, Risks down the right; then
// Launch, Audience up the left. Two subsections under Growth, a thread on Pricing.
const boxes = [
  box("t", 0, 0, 0, 0, null),
  box("growth", 1, 300, -60, 1),
  box("pricing", 2, 300, 0, 1),
  box("risks", 3, 300, 60, 1),
  box("launch", 4, -300, 30, -1),
  box("audience", 5, -300, -30, -1),
  box("g1", 6, 520, -90, 1, "growth"),
  box("g2", 7, 520, -30, 1, "growth"),
  { ...box("th", 0, 520, 10, 1, "pricing"), kind: "thread" },
];

describe("where a dragged section lands", () => {
  it("goes under the section the pointer is on, after what is there", () => {
    const l = landingAt(boxes, "risks", 300, -60);
    expect(l?.parent).toBe("growth");
    expect(l?.place).toBeNull();
    // A slot below the last child, lined up with its near edge.
    expect(l?.mark).toMatchObject({ slot: true, x: 520 });
    expect(l?.mark.y).toBeGreaterThan(-30 + 20);
  });

  it("shows a box its own size beside a section with nothing under it", () => {
    const l = landingAt(boxes, "g1", 300, 60);
    expect(l).toMatchObject({ parent: "risks", place: null });
    expect(l?.mark).toEqual({ x: 300 + 50 + 40 + 50, y: 60, w: 100, h: 40, slot: false });
  });

  it("is free away from every box: only a box under the held one takes it", () => {
    // Just below Risks, within its width: beside it, after it.
    expect(landingAt(boxes, "g1", 300, 60 + 20 + 10)).toMatchObject({
      parent: "t",
      place: { before: null, after: 3 },
    });
    // Anywhere between two boxes of a column, however far apart: between them.
    const far = boxes.map((b) => (b.id === "risks" ? { ...b, y: 300 } : b));
    expect(landingAt(far, "g1", 300, 150)).toMatchObject({
      parent: "t",
      place: { before: 3, after: null },
    });
    // Further below, and past its end: nothing takes it, so it stays where it is put.
    expect(landingAt(boxes, "g1", 300, 60 + 20 + 30)).toBeNull();
    expect(landingAt(boxes, "g1", 300 + 50 + 100, 100)).toBeNull();
    // Zoomed out, the band is as tall on screen.
    expect(landingAt(boxes, "g1", 300, 60 + 20 + 25, 0.5)?.parent).toBe("t");
  });

  it("reorders, never nests, with the pointer past a box's end (dragging a wide box by a narrow one)", () => {
    // Level with Pricing but past its end: beside it, not under it.
    // The held box, 100 wide and held by its right end, still covers Pricing's end.
    const mx = 300 + 50 + 60 - 40;
    expect(landingAt(boxes, "g1", 300 + 50 + 60, 5, 1, null, mx)).toMatchObject({
      parent: "t",
      place: { before: 3, after: null },
    });
    // Above Pricing and past its end: between Growth and Pricing.
    expect(landingAt(boxes, "g1", 300 + 50 + 60, -15, 1, null, mx)).toMatchObject({
      parent: "t",
      place: { before: 2, after: null },
    });
    // Onto its middle, it goes under it.
    expect(landingAt(boxes, "g1", 300, 0)?.parent).toBe("pricing");
  });

  it("takes nothing near the title but off it", () => {
    expect(landingAt(boxes, "g1", 0, 50)).toBeNull();
  });

  it("goes under the title anywhere on its box, not only its middle", () => {
    // Near the title's bottom edge, where another box would read it as beside.
    expect(landingAt(boxes, "g1", 30, 18)).toMatchObject({ parent: "t", onto: true, side: 1 });
    expect(landingAt(boxes, "g1", -30, -18)).toMatchObject({ parent: "t", side: -1 });
    // One already under the title has nowhere to go on it.
    expect(landingAt(boxes, "risks", 30, 18)).toBeNull();
  });

  it("keeps a box that is taking it until the drag leaves that box", () => {
    const on = landingAt(boxes, "g1", 300, 0);
    expect(on).toMatchObject({ parent: "pricing", onto: true });
    // Pricing's lower edge: beside it for a drag that comes in there, still under it for one already on it.
    expect(landingAt(boxes, "g1", 300, 16)).toMatchObject({ parent: "t", onto: false });
    expect(landingAt(boxes, "g1", 300, 16, 1, on)?.parent).toBe("pricing");
    // Off the box, it lets go.
    expect(landingAt(boxes, "g1", 300, 26, 1, on)).toMatchObject({ parent: "t", onto: false });
    expect(landingAt(boxes, "g1", 300 + 60, 16, 1, on)).toMatchObject({ parent: "t", onto: false });
    // Another box's hold, or a place beside this box's children, holds nothing here.
    const onRisks = landingAt(boxes, "g1", 300, 60);
    expect(landingAt(boxes, "g1", 300, 16, 1, onRisks)?.parent).toBe("t");
    const besideG2 = landingAt(boxes, "risks", 520, -45);
    expect(besideG2).toMatchObject({ parent: "growth", onto: false });
    expect(landingAt(boxes, "risks", 300, -60 + 16, 1, besideG2)?.parent).toBe("t");
  });

  it("goes beside a section when just above or below it", () => {
    // Above Pricing: between Growth and Pricing.
    expect(landingAt(boxes, "risks", 300, -15)).toMatchObject({
      parent: "t",
      place: { before: 2, after: null },
      side: 1,
      mark: { slot: true, y: -30 },
    });
    // Below the last: after it.
    expect(landingAt(boxes, "g1", 300, 60 + 30)).toMatchObject({
      parent: "t",
      place: { before: null, after: 3 },
      side: 1,
    });
    // Between another parent's children.
    expect(landingAt(boxes, "risks", 520, -45)).toMatchObject({
      parent: "growth",
      place: { before: 7, after: null },
    });
    expect(landingAt(boxes, "risks", 520, -45)?.side).toBeUndefined();
  });

  it("reads the title's left side bottom up", () => {
    // Above Audience, the top of the left side: the last on the page.
    expect(landingAt(boxes, "growth", -300, -30 - 15)).toMatchObject({
      parent: "t",
      place: { before: null, after: 5 },
      side: -1,
    });
    // Between Audience and Launch: after Launch on the page, before Audience.
    expect(landingAt(boxes, "growth", -300, 15)).toMatchObject({
      place: { before: 5, after: null },
      side: -1,
    });
  });

  it("takes the pointer's side of the title, at the bottom of that side", () => {
    expect(landingAt(boxes, "g1", 30, 0)).toMatchObject({
      parent: "t",
      place: { before: null, after: 3 },
      side: 1,
    });
    expect(landingAt(boxes, "g1", -30, 0)).toMatchObject({
      parent: "t",
      place: { before: 4, after: null },
      side: -1,
    });
  });

  it("is nothing where it already is", () => {
    // On its own parent.
    expect(landingAt(boxes, "g1", 300, -60)).toBeNull();
    // Just below the sibling above it, or above the one below.
    expect(landingAt(boxes, "pricing", 300, -60 + 15)).toBeNull();
    expect(landingAt(boxes, "pricing", 300, 60 - 15)).toBeNull();
  });

  it("never lands in its own branch, on a thread, or for the title", () => {
    expect(landingAt(boxes, "growth", 520, -90)?.parent).not.toBe("g1");
    expect(landingAt(boxes, "risks", 520, 10)?.parent).not.toBe("th");
    expect(landingAt(boxes, "t", 300, 0)).toBeNull();
  });

  it("shrinks the slot to the gap it sits in", () => {
    const tight = boxes.map((b) => (b.id === "pricing" ? { ...b, y: -14 } : b));
    const l = landingAt(tight, "risks", 300, -30);
    expect(l?.mark.h).toBeLessThan(16);
    expect(l?.mark.h).toBeGreaterThanOrEqual(2);
  });
});
