import { describe, expect, it } from "vitest";
import { REPLY_CARD_W, replyCardPlace } from "./reply-card-place.ts";

const win = { width: 1440, height: 900 };

describe("where a chat row's reply card opens", () => {
  it("sits left of the panel, level with its row, off the list", () => {
    const p = replyCardPlace({ row: { top: 300 }, panel: { left: 1100 }, window: win, height: 90 });
    expect(p).toEqual({ top: 300, right: 1440 - 1100 + 8 });
    // Its right edge is left of the panel's left edge: it covers no row.
    expect(win.width - p.right).toBeLessThan(1100);
  });

  it("stays inside the window for a row at the foot of the list", () => {
    const p = replyCardPlace({ row: { top: 880 }, panel: { left: 1100 }, window: win, height: 90 });
    expect(p.top).toBe(900 - 90 - 8);
  });

  it("keeps to the window where there's no room left of the panel", () => {
    // A narrow window with the panel floating over most of it.
    const narrow = { width: 500, height: 700 };
    const p = replyCardPlace({
      row: { top: 100 },
      panel: { left: 120 },
      window: narrow,
      height: 90,
    });
    expect(narrow.width - p.right - REPLY_CARD_W).toBeGreaterThanOrEqual(8);
  });
});
