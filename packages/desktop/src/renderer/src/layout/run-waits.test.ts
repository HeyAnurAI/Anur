import { describe, expect, it } from "vitest";
import { waitsOn } from "./run-waits.ts";

describe("what a waiting task says on hover (31.10)", () => {
  it("says what it waits on, in the run's own words", () => {
    const w = waitsOn({
      kind: "needs_you",
      note: "The Figma connector needs sign-in.",
      send: null,
    });
    expect(w).toEqual({
      label: "Waits on you",
      note: "The Figma connector needs sign-in.",
      next: "Next: do that, then reply in",
      chat: true,
    });
  });

  it("points at Send when something is ready to go out", () => {
    const w = waitsOn({ kind: "needs_you", note: "", send: "the Gmail draft to Arjun" });
    expect(w?.label).toBe("Waits on your Send");
    expect(w?.note).toBe("the Gmail draft to Arjun, unsent.");
    expect(w?.chat).toBe(false);
  });

  it("says what's left, or what blocked it", () => {
    expect(waitsOn({ kind: "partial", note: "The FAQ is left.", send: null })?.label).toBe(
      "Left to do",
    );
    expect(waitsOn({ kind: "blocked", note: "No access to the repo.", send: null })?.label).toBe(
      "Blocked",
    );
  });

  it("says nothing for a run that's done, had nothing to do, or gave no note", () => {
    expect(waitsOn({ kind: "done", note: "Sent.", send: null })).toBeNull();
    expect(waitsOn({ kind: "nothing", note: "", send: null })).toBeNull();
    expect(waitsOn({ kind: "partial", note: " ", send: null })).toBeNull();
    expect(waitsOn(null)).toBeNull();
  });
});
