import { describe, expect, it, vi } from "vitest";

vi.mock("../bridge.ts", () => ({ anur: { call: vi.fn(), on: vi.fn() } }));

import { aloud, workingWord } from "./voice-session.ts";

describe("voice mode's words on the map", () => {
  it("says what an action came to as a person would", () => {
    expect(aloud("Dark mode")).toBe("Dark mode.");
    expect(aloud("Write the run sheet: done · Write the run sheet: high priority")).toBe(
      "Write the run sheet, done and high priority.",
    );
    expect(aloud("Audience: blue · Folded Launch day")).toBe("Audience, blue. Folded Launch day.");
  });

  it("names a step in one word, and never says Thinking", () => {
    expect(workingWord("Read · notes.md")).toBe("Reading");
    expect(workingWord("Grep · launch")).toBe("Searching");
    expect(workingWord("anur: anur_run_action")).toBe("Updating the map");
    expect(workingWord("Something else")).toBe("Checking");
  });
});
