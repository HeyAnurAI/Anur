import { describe, expect, it } from "vitest";
import { sharedVoiceDir } from "./voice-dir.ts";

describe("voice's folder, shared by Anur and Anur Connect", () => {
  it("is Anur's own, in its Anur Desktop profile", () => {
    expect(sharedVoiceDir("/Users/me/Library/Application Support")).toBe(
      "/Users/me/Library/Application Support/Anur Desktop/voice",
    );
  });
});
