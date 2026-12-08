import { describe, expect, it } from "vitest";
import { LAND_GRACE_MS, waitingEdits } from "./waiting-edits.ts";

const NOW = Date.parse("2026-12-08T10:00:00.000Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();

describe("proposed edits that wait on the person", () => {
  it("holds back one that lands by itself while the page puts it in, and says when to look again", () => {
    const out = waitingEdits([{ thread: "a", lands: true, at: ago(1000) }], NOW);
    expect(out.shown).toEqual([]);
    expect(out.recheckIn).toBe(LAND_GRACE_MS - 1000);
  });

  it("offers one that should have landed and didn't, as one that clashed with typing", () => {
    const late = { thread: "a", lands: true, at: ago(LAND_GRACE_MS + 10) };
    expect(waitingEdits([late], NOW)).toEqual({ shown: [late], recheckIn: null });
  });

  it("offers one from a chat that asks first at once, and one with no time", () => {
    const asks = { thread: "b", lands: false, at: ago(10) };
    const old: { thread: string; lands?: boolean } = { thread: "c" };
    expect(waitingEdits([asks, old], NOW).shown).toEqual([asks, old]);
  });
});
