import { describe, expect, it } from "vitest";
import { logMel } from "./hear-whisper.ts";

describe("sound as Whisper takes it", () => {
  it("is eighty bands by three thousand frames, quiet all one value", () => {
    const mel = logMel(new Float32Array(16_000));
    expect(mel.length).toBe(80 * 3000);
    expect(new Set(mel).size).toBe(1);
  });

  it("puts a tone in its band, only while it sounds", () => {
    // One second of 1 kHz, then nothing.
    const pcm = Float32Array.from(
      { length: 16_000 },
      (_, i) => Math.sin((2 * Math.PI * 1000 * i) / 16_000) * 0.5,
    );
    const mel = logMel(pcm);
    const at = (band: number, frame: number) => mel[band * 3000 + frame] ?? 0;
    const loudest = Array.from({ length: 80 }, (_, b) => at(b, 50)).reduce(
      (best, v, b, all) => (v > (all[best] ?? 0) ? b : best),
      0,
    );
    // 1 kHz is a third of the way up Whisper's mel scale, which runs to 8 kHz: about band 26.
    expect(loudest).toBeGreaterThan(23);
    expect(loudest).toBeLessThan(29);
    // After the sound, that band is as quiet as any other.
    expect(at(loudest, 50)).toBeGreaterThan(at(loudest, 2000) + 0.5);
    expect(at(loudest, 2000)).toBe(at(0, 2000));
  });
});
