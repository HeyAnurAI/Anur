import { describe, expect, it } from "vitest";
import { VOICE_STYLE } from "../../../shared/voice-ask.ts";
import { loadVoiceStyle, saveVoiceStyle } from "./voice-pref.ts";

const store = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    size: () => m.size,
  };
};

describe("How it answers, kept on this computer", () => {
  it("keeps the person's own text", () => {
    const s = store();
    saveVoiceStyle(" Be brief. ", s);
    expect(loadVoiceStyle(s)).toBe("Be brief.");
  });

  it("keeps nothing for the default or an emptied box", () => {
    const s = store();
    saveVoiceStyle("Be brief.", s);
    saveVoiceStyle(VOICE_STYLE, s);
    expect(s.size()).toBe(0);
    saveVoiceStyle("Be brief.", s);
    saveVoiceStyle("  ", s);
    expect(loadVoiceStyle(s)).toBe("");
  });
});
