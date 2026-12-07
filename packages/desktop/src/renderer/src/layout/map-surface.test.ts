import { describe, expect, it } from "vitest";
import { SURFACE_ORDER, surfaceShown } from "./map-surface.ts";

describe("one floating surface on the map at a time", () => {
  it("a task's Execute · Done beats the card that opened on hover", () => {
    expect(surfaceShown({ tools: true, card: true })).toBe("tools");
  });

  it("a card asked for (⌘I, or being typed in) beats the rest", () => {
    expect(surfaceShown({ tools: true, card: true }, true)).toBe("card");
    expect(surfaceShown({ marks: true, card: true }, true)).toBe("card");
  });

  it("a picker, the / list or the note field beats a task's bar", () => {
    expect(surfaceShown({ marks: true, tools: true })).toBe("marks");
    expect(surfaceShown({ commands: true, tools: true, card: true })).toBe("commands");
    expect(surfaceShown({ note: true, commands: true })).toBe("note");
  });

  it("shows any one alone, and nothing when none is open", () => {
    for (const s of SURFACE_ORDER) expect(surfaceShown({ [s]: true })).toBe(s);
    expect(surfaceShown({})).toBe(null);
    // Asked for, but not open, the card isn't shown.
    expect(surfaceShown({ tools: true }, true)).toBe("tools");
  });
});
