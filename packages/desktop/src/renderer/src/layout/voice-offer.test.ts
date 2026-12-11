import { describe, expect, it } from "vitest";
import { readyOf } from "./voice-offer.ts";

const all = { hear: "ready", speak: "ready", turn: "ready", on: true };

describe("whether voice mode can be used", () => {
  it("is ready only when both models that hear and the voice are here", () => {
    expect(readyOf(all)).toBe("ready");
    expect(readyOf({ ...all, turn: "getting" })).toBe("getting");
    expect(readyOf({ ...all, speak: "none" })).toBe("getting");
  });

  it("is off when it isn't switched on, and absent with nowhere to hear from", () => {
    expect(readyOf({ hear: "none", speak: "none", turn: "none", on: false })).toBe("off");
    expect(readyOf(null)).toBe("absent");
  });
});
