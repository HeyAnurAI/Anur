import { describe, expect, it, vi } from "vitest";

vi.mock("../bridge.ts", () => ({ anur: { call: vi.fn(), on: vi.fn() } }));

import { aloud, interrupts, sentencesIn, spokenText, workingWord } from "./voice-session.ts";

describe("voice mode's words", () => {
  it("says what an action came to as a person would", () => {
    expect(aloud("Dark mode")).toBe("Dark mode.");
    expect(aloud("Write the run sheet: done · Write the run sheet: high priority")).toBe(
      "Write the run sheet, done and high priority.",
    );
    expect(aloud("Audience: blue · Folded Launch day")).toBe("Audience, blue. Folded Launch day.");
  });

  it("cuts a reply into whole sentences as it is written, keeping the unfinished end", () => {
    expect(sentencesIn("It's for founders. And product peo")).toEqual({
      whole: ["It's for founders."],
      rest: "And product peo",
    });
    expect(sentencesIn("Still writing")).toEqual({ whole: [], rest: "Still writing" });
    expect(sentencesIn("One. Two! Three? ").whole).toEqual(["One.", "Two!", "Three?"]);
  });

  it("speaks a reply's words, not its Markdown, code or emoji", () => {
    expect(spokenText("**Done.** See [the doc](https://x.y) 🎉\n```js\nconst a = 1\n```")).toBe(
      "Done. See the doc",
    );
  });

  it("is interrupted by the person's own words, never by its own or by a backchannel", () => {
    const reply =
      "There are six risks on the map. The biggest is the build slipping past the freeze.";
    expect(interrupts("okay", reply)).toBe(false);
    expect(interrupts("mm yeah right", reply)).toBe(false);
    // The reply leaking back into the microphone.
    expect(interrupts("the biggest is the build slipping", reply)).toBe(false);
    expect(interrupts("wait, go back to pricing", reply)).toBe(true);
    // One stray word of their own is not enough.
    expect(interrupts("okay pricing", reply)).toBe(false);
  });

  it("names a step in one word, and never says Thinking", () => {
    expect(workingWord("Read · notes.md")).toBe("Reading");
    expect(workingWord("Grep · launch")).toBe("Searching");
    expect(workingWord("anur: anur_run_action")).toBe("Updating the map");
    expect(workingWord("Something else")).toBe("Checking");
  });
});
