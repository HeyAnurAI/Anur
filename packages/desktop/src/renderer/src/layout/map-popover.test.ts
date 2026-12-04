import { describe, expect, it } from "vitest";
import { popClass, popPlace, slideIn } from "./map-popover.ts";

const at = (o: Partial<Parameters<typeof popPlace>[0]>) =>
  popClass(
    popPlace({ side: 1, nothingPast: true, top: 400, bottom: 420, height: 900, need: 60, ...o }),
  );

describe("where a pop-up on the map opens", () => {
  it("goes beside a thing with nothing past it, on its side", () => {
    expect(at({})).toBe("map-pop beside");
    expect(at({ side: -1 })).toBe("map-pop beside left");
  });
  it("goes above a thing with something past it, or the title", () => {
    expect(at({ nothingPast: false })).toBe("map-pop above");
    expect(at({ side: 0 })).toBe("map-pop above");
  });
  it("keeps a bar on its row when there's no room beside, never over the idea above", () => {
    expect(at({ outer: 1300, width: 1440, wide: 200 })).toBe("map-pop beside");
    expect(at({ side: -1, outer: 80, width: 1440, wide: 200 })).toBe("map-pop beside left");
  });
  it("slides a drawn pop-up in just enough to stay inside the map", () => {
    const map = { left: 0, right: 1000 };
    expect(slideIn({ left: 900, right: 1050 }, map)).toBe(-58);
    expect(slideIn({ left: -30, right: 120 }, map)).toBe(38);
    expect(slideIn({ left: 400, right: 550 }, map)).toBe(0);
  });
  it("sends the tall / list above when there's no room beside", () => {
    expect(at({ need: 230, outer: 1300, width: 1440, wide: 340 })).toBe("map-pop above");
  });
  it("flips near the window's edge", () => {
    expect(at({ nothingPast: false, top: 20, bottom: 40 })).toBe("map-pop below");
    expect(at({ top: 860, bottom: 880, need: 230 })).toBe("map-pop beside low");
  });
});
