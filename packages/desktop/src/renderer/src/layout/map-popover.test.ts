import { describe, expect, it } from "vitest";
import { popClass, popPlace } from "./map-popover.ts";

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
  it("flips near the window's edge", () => {
    expect(at({ nothingPast: false, top: 20, bottom: 40 })).toBe("map-pop below");
    expect(at({ top: 860, bottom: 880, need: 230 })).toBe("map-pop beside low");
  });
});
