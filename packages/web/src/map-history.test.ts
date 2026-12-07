import { describe, expect, it } from "vitest";
import { HISTORY_MAX, entryOf, keep, readHistory, titleOf, whenLabel } from "./map-history.ts";
import type { Saved } from "./saved.ts";

const map = (text: string): Saved => ({
  version: 3,
  text,
  boxes: [],
  positions: {},
  ink: [],
  threads: [],
});

describe("map history on the web map", () => {
  it("names a map by its title, else Untitled map", () => {
    expect(titleOf("# Launch kickoff map\n\n## Goal\n")).toBe("Launch kickoff map");
    expect(titleOf("## Goal only\n")).toBe("Untitled map");
  });

  it("keeps the newest first, never an empty map, at most HISTORY_MAX", () => {
    const a = entryOf(map("# A"), "2026-12-01T00:00:00.000Z", "a");
    const b = entryOf(map("# B"), "2026-12-05T00:00:00.000Z", "b");
    expect(keep([a], b).map((e) => e.id)).toEqual(["b", "a"]);
    expect(keep([a], entryOf(map("  "), "2026-12-06T00:00:00.000Z"))).toEqual([a]);
    const many = Array.from({ length: HISTORY_MAX + 5 }, (_, i) =>
      entryOf(map(`# ${String(i)}`), new Date(2026, 0, i + 1).toISOString(), String(i)),
    );
    const kept = keep(many, null);
    expect(kept).toHaveLength(HISTORY_MAX);
    expect(kept[0]?.id).toBe(String(HISTORY_MAX + 4));
  });

  it("reads back only entries it can open", () => {
    const good = entryOf(map("# A"), "2026-12-01T00:00:00.000Z", "a");
    expect(readHistory([good, { id: 1 }, null, "x"])).toEqual([good]);
    expect(readHistory(undefined)).toEqual([]);
  });

  it("says when a map was last changed as people do", () => {
    const now = new Date(2026, 11, 6, 18, 0);
    expect(whenLabel(new Date(2026, 11, 6, 17, 58).toISOString(), now)).toBe("2 min ago");
    expect(whenLabel(new Date(2026, 11, 5, 16, 12).toISOString(), now)).toBe("Yesterday, 4:12 pm");
    expect(whenLabel(new Date(2026, 11, 3, 9, 0).toISOString(), now)).toBe("Dec 3");
  });
});
