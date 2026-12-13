import { describe, expect, it } from "vitest";
import { DEFAULT_FLAGS, FEATURES, SWITCHABLE, flagsFrom, isSwitchable } from "./features.ts";

describe("the Core features registry", () => {
  it("keeps Page and map, and Think, always on; the rest switch", () => {
    expect(FEATURES.filter((f) => f.always).map((f) => f.id)).toEqual(["page-map", "think"]);
    expect(SWITCHABLE).toEqual(["links", "history", "actions"]);
    expect(isSwitchable("think")).toBe(false);
    expect(isSwitchable("history")).toBe(true);
  });

  it("reads every feature as on, whatever was saved: none can be turned off (2026-12-12)", () => {
    expect(flagsFrom(undefined)).toEqual(DEFAULT_FLAGS);
    expect(flagsFrom({ actions: false, links: false, history: false })).toEqual(DEFAULT_FLAGS);
    expect(flagsFrom(undefined, { sectionHistory: false })).toEqual(DEFAULT_FLAGS);
  });
});
