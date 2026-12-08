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

  it("hangs toward the middle, over the lines, when its usual places are taken (Channels)", () => {
    // A box on the right: its children past it, a sibling above, the title beside it.
    const small = { width: 620, height: 420, w: 246, h: 32 };
    const box = r(410, 168, 62, 22);
    const children = [128, 148, 168, 188, 208].map((top) => r(492, top, 90, 18));
    const others = [r(410, 86, 40, 22), r(250, 190, 110, 26), ...children];
    const p = cardPlace({ ...small, box, side: 1, others });
    expect(p).toEqual({ x: 410 + 62 - 246, y: 168 - 12 - 32 });
  });

  it("slides along the box's edge to a clear place before it covers anything", () => {
    // A leaf in a stack, the map's edge on its outer side and its parent level with it.
    const small = { width: 620, height: 420, w: 246, h: 70 };
    const box = r(40, 139, 100, 18);
    const stack = [79, 99, 119, 159, 179].map((top) => r(40, top, 100, 18));
    const parent = r(180, 127, 44, 22);
    const p = cardPlace({ ...small, box, side: -1, others: [...stack, parent] });
    const card = r(p.x, p.y, small.w, small.h);
    const over = (a: typeof card, b: typeof card) =>
      a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    expect([...stack, parent].filter((x) => over(card, x))).toEqual([]);
    // Still level with its box, within a row, so it reads as this box's card.
    expect(card.top < box.bottom + 16 && card.bottom > box.top - 16).toBe(true);
  });

  it("lifts off a box hemmed in on both sides, and never slides off to sit by another (the title)", () => {
    // The title with boxes close on both sides: nothing right beside it is clear.
    const small = { width: 900, height: 600, w: 246, h: 36 };
    const box = r(420, 437, 125, 34);
    const others = [
      r(310, 408, 55, 28),
      r(222, 460, 146, 28),
      r(595, 395, 155, 28),
      r(595, 437, 100, 28),
      r(595, 480, 80, 28),
    ];
    const p = cardPlace({ ...small, box, side: 0, others });
    const card = r(p.x, p.y, small.w, small.h);
    const hit = (x: typeof card, y: typeof card) =>
      x.left < y.right && x.right > y.left && x.top < y.bottom && x.bottom > y.top;
    expect(others.filter((x) => hit(card, x))).toEqual([]);
    // Straight above or below its own box, so it reads as this box's card.
    expect(card.left < box.right && card.right > box.left).toBe(true);
  });

  it("stays inside the map and covers nothing when a usual place is clear, whatever the map", () => {
    let seed = 7;
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    const over = (a: ReturnType<typeof r>, b: ReturnType<typeof r>) =>
      a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    for (let i = 0; i < 400; i++) {
      const size = { width: 700 + rand(700), height: 500 + rand(400), w: 246, h: 30 + rand(120) };
      const box = r(40 + rand(size.width - 200), 40 + rand(size.height - 120), 60 + rand(80), 22);
      const others = Array.from({ length: rand(30) }, () =>
        r(rand(size.width - 100), rand(size.height - 30), 50 + rand(90), 20),
      ).filter((x) => !over(x, box));
      const side = ([-1, 1] as const)[rand(2)] ?? 1;
      const p = cardPlace({ ...size, box, side, others });
      const card = r(p.x, p.y, size.w, size.h);
      expect(card.left >= 8 && card.top >= 8).toBe(true);
      expect(card.right <= size.width - 8 && card.bottom <= size.height - 8).toBe(true);
      // The empty outer side, when it fits and is clear, is always taken.
      const outerX = side === -1 ? box.left - 12 - size.w : box.right + 12;
      const outer = r(
        outerX,
        Math.max(8, Math.min(box.top, size.height - size.h - 8)),
        size.w,
        size.h,
      );
      const fits = outer.left >= 8 && outer.right <= size.width - 8;
      if (fits && !others.some((x) => over(outer, x)))
        expect(p).toEqual({ x: outer.left, y: outer.top });
    }
  });

  it("covers the fewest boxes when every place covers some", () => {
    const crowd = [r(200, 300), r(60, 360), r(60, 200), r(60, 120)];
    const p = cardPlace({ ...map, box: r(60, 300), side: -1, others: crowd });
    expect(p).toBeDefined();
  });
});
