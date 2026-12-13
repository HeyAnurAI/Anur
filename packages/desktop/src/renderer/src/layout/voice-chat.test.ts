import { describe, expect, it } from "vitest";
import { newFromVoiceChat } from "./voice-chat.ts";

describe("what voice mode's chat puts on the map (2026-12-12)", () => {
  it("goes to the voice chat's new ideas and tasks, on any box, once each", () => {
    const seen = new Set(["o:old"]);
    const ideas = [
      { id: "o:old", thread: "voice" },
      { id: "o:new", thread: "voice" },
      { id: "o:other", thread: "another" },
    ];
    expect(newFromVoiceChat(ideas, "voice", seen)).toEqual(["o:new"]);
    expect(newFromVoiceChat(ideas, "voice", seen)).toEqual([]);
  });

  it("goes to nothing with voice mode off", () => {
    expect(newFromVoiceChat([{ id: "o:a", thread: "t" }], null, new Set())).toEqual([]);
  });
});
