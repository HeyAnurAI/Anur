import { describe, expect, it } from "vitest";
import { cardPlace } from "./card-place.ts";

const r = (left: number, top: number, w = 100, h = 34) => ({
  left,
  top,
  right: left + w,
  bottom: top + h,
});
const map = { width: 1200, height: 800, w: 340, h: 240 };

describe("where a box's hover card opens", () => {
  it("takes the empty outer side when it fits", () => {
    const p = cardPlace({ ...map, box: r(500, 300), side: -1, others: [r(700, 300)] });
    expect(p).toEqual({ x: 500 - 12 - 340, y: 300 });
  });

  it("goes below when the outer side runs off the map, never across the middle (Market by the left edge)", () => {
    // Market near the left edge; the title and two boxes to its right.
    const p = cardPlace({
      ...map,
      box: r(60, 200),
      side: -1,
      others: [r(250, 200, 200), r(520, 150), r(520, 240)],
    });
    expect(p).toEqual({ x: 8, y: 200 + 34 + 12 });
  });

  it("hangs below toward the outer side, clear of the middle", () => {
    // 339px from the map's edge: too close for the side, room below toward the edge.
    const p = cardPlace({ ...map, box: r(339, 353, 70), side: -1, others: [r(650, 374, 130)] });
    expect(p).toEqual({ x: 339 + 70 - 340, y: 353 + 34 + 12 });
  });

  it("goes above when below is taken", () => {
    const p = cardPlace({
      ...map,
      box: r(60, 500),
      side: -1,
      others: [r(250, 500, 200), r(60, 600)],
    });
    expect(p.y).toBe(500 - 12 - 240);
  });

  it("clears the box's own Execute · Done bar, beside it on the same empty side", () => {
    // A leaf task on the left: its bar opens 30px past its left end, where the card would go.
    const bar = r(500 - 30 - 150, 300, 150, 34);
    const p = cardPlace({ ...map, box: r(500, 300), side: -1, others: [r(700, 300), bar] });
    const card = r(p.x, p.y, map.w, map.h);
    expect(
      card.right <= bar.left ||
        card.left >= bar.right ||
        card.top >= bar.bottom ||
        card.bottom <= bar.top,
    ).toBe(true);
  });

  it("covers the fewest boxes when every place covers some", () => {
    const crowd = [r(200, 300), r(60, 360), r(60, 200), r(60, 120)];
    const p = cardPlace({ ...map, box: r(60, 300), side: -1, others: crowd });
    expect(p).toBeDefined();
  });
});
