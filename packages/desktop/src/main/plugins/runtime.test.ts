import { describe, expect, it } from "vitest";
import { everyMs, MIN_EVERY_MS } from "./runtime.ts";

describe("a plugin's timer", () => {
  // The floor was 15 s, so the Git plugin's 2 s check for a settled conflict ran every 15 (2026-12-10).
  it("runs as often as a plugin asks, down to 2 seconds", () => {
    expect(MIN_EVERY_MS).toBe(2_000);
    expect(everyMs(2_000)).toBe(2_000);
    expect(everyMs(15_000)).toBe(15_000);
    expect(everyMs(60_000)).toBe(60_000);
  });

  it("never runs more often than every 2 seconds", () => {
    expect(everyMs(0)).toBe(2_000);
    expect(everyMs(500)).toBe(2_000);
  });
});
