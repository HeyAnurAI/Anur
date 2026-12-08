import { describe, expect, it } from "vitest";
import { exampleWaits, firstMapMade, welcomeDone, welcomeWaits } from "./welcome.ts";

function storeOf(entries: Record<string, string> = {}) {
  const m = new Map(Object.entries(entries));
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
}

describe("the welcome", () => {
  it("waits for someone new until they send or open something, then never returns", () => {
    const s = storeOf();
    expect(welcomeWaits(s)).toBe(true);
    // Quit without typing: the space's empty tabs were saved, and it still waits.
    s.setItem("anur.tabs:/a", '{"tabs":[]}');
    expect(welcomeWaits(s)).toBe(true);
    welcomeDone(s);
    expect(welcomeWaits(s)).toBe(false);
  });

  it("never shows to someone who used Anur before it", () => {
    expect(welcomeWaits(storeOf({ "anur.recent:/work": '["Plan.md"]' }))).toBe(false);
    expect(welcomeWaits(storeOf({ "anur.docPlaces:/work": '{"Plan.md":{}}' }))).toBe(false);
  });

  it("isn't put off by a space left with nothing opened", () => {
    expect(welcomeWaits(storeOf({ "anur.recent:/work": "[]" }))).toBe(true);
  });
});

describe("Try an example", () => {
  it("shows until a first map is made, then never again", () => {
    const s = storeOf();
    expect(exampleWaits(s)).toBe(true);
    expect(exampleWaits(s)).toBe(true);
    firstMapMade(s);
    expect(exampleWaits(s)).toBe(false);
  });

  it("never shows to someone who used Anur before it", () => {
    expect(exampleWaits(storeOf({ "anur.recent:/work": '["Plan.md"]' }))).toBe(false);
  });
});
