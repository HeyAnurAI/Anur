import { describe, expect, it } from "vitest";
import { VOICE_STYLE, voiceMessage } from "./voice-ask.ts";

describe("the voice ask", () => {
  it("carries the default style, then the fixed rules, then the words said", () => {
    const m = voiceMessage("go to Venue");
    expect(m).toContain(VOICE_STYLE);
    expect(m).toContain("reply with only the word Done");
    expect(m.endsWith("\n\ngo to Venue")).toBe(true);
  });

  it("puts the person's own style in place of the default, keeping the rules", () => {
    const m = voiceMessage("hi", undefined, undefined, "  Answer like a pirate.  ");
    expect(m).toContain(
      "Your replies are read out to the person. Answer like a pirate. When they ask",
    );
    expect(m).not.toContain(VOICE_STYLE);
    expect(m).toContain("words first, so they hear you at once");
  });

  it("falls back to the default for an empty style", () => {
    expect(voiceMessage("hi", undefined, undefined, "   ")).toContain(VOICE_STYLE);
  });

  it("on the page, says there is no map in place of the map's rules", () => {
    const m = voiceMessage("what is this doc about", undefined, undefined, undefined, true);
    expect(m).toContain(VOICE_STYLE);
    expect(m).toContain("not on its map");
    expect(m).not.toContain("box.pick");
    expect(m).toContain("reply with only the word Done");
    expect(m.endsWith("\n\nwhat is this doc about")).toBe(true);
  });
});
