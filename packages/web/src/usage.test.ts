import { afterEach, describe, expect, it, vi } from "vitest";
import { setShareUsage, shareUsage } from "./usage.ts";

function at(hostname: string) {
  const kept = new Map<string, string>();
  vi.stubGlobal("location", { hostname });
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => kept.set(k, v),
    removeItem: (k: string) => kept.delete(k),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Share Usage Data", () => {
  it("is on for the hosted map until turned off", () => {
    at("map.heyanur.ai");
    expect(shareUsage()).toBe(true);
    setShareUsage(false);
    expect(shareUsage()).toBe(false);
    setShareUsage(true);
    expect(shareUsage()).toBe(true);
  });

  it("is off for a map on localhost until turned on", () => {
    at("localhost");
    expect(shareUsage()).toBe(false);
    setShareUsage(true);
    expect(shareUsage()).toBe(true);
    setShareUsage(false);
    expect(shareUsage()).toBe(false);
  });
});
