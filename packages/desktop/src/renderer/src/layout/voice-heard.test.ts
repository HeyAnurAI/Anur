import { describe, expect, it } from "vitest";
import { Heard } from "./voice-heard.ts";

const frames = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i * 32);

describe("what the voice detector has said", () => {
  it("takes a stretch of voice as someone beginning, and a click as nothing", () => {
    const h = new Heard();
    h.add(frames(1000, 4), [0, 0.9, 0, 0], 1130);
    expect(h.begun(1130)).toBe(false);
    h.add(frames(1128, 4), [0.9, 0.9, 0.9, 0.9], 1260);
    expect(h.begun(1260)).toBe(true);
  });

  it("goes by when the sound was captured, so a late answer is not a voice now", () => {
    const h = new Heard();
    h.add(frames(1000, 4), [0.9, 0.9, 0.9, 0.9], 2200);
    expect(h.voiceWithin(2200, 300)).toBe(false);
    expect(h.begun(2200)).toBe(false);
    expect(h.answering(2200)).toBe(true);
    expect(h.answering(3000)).toBe(false);
  });

  it("measures sound with nobody's voice in it on the judged stretch only", () => {
    const h = new Heard();
    h.add(frames(1000, 4), [0.9, 0.9, 0.9, 0.9], 1130);
    expect(h.voiceless()).toBe(0);
    h.add(frames(1128, 30), Array<number>(30).fill(0.02), 2100);
    expect(h.voiceless()).toBeGreaterThan(900);
  });
});
