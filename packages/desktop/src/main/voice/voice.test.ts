import { mkdtempSync } from "node:fs";
import { access, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { HearingPart, SpeakingPart } from "./parts.ts";
import { sharedVoiceDir, Voice } from "./voice.ts";

const exists = (file: string) =>
  access(file).then(
    () => true,
    () => false,
  );

/** A part whose files are one small file, written as a fetch would. */
function part(name: string): HearingPart & SpeakingPart {
  return {
    name,
    ready: async (dir) => {
      await mkdir(path.join(dir, name), { recursive: true });
      await writeFile(path.join(dir, name, "model.onnx"), "x");
    },
    hear: () => Promise.resolve(""),
    speak: () => Promise.resolve(),
  };
}

const voiceIn = (dir: string, who: string) =>
  new Voice(dir, part("hear"), part("turn"), part("speak"), undefined, who);

describe("voice's folder, shared by Anur and Anur Connect", () => {
  it("is Anur's own, in its Anur Desktop profile", () => {
    expect(sharedVoiceDir("/Users/me/Library/Application Support")).toBe(
      "/Users/me/Library/Application Support/Anur Desktop/voice",
    );
  });

  it("keeps the files while another app has voice on, and removes them with the last", async () => {
    const dir = path.join(mkdtempSync(path.join(tmpdir(), "anur-voice-")), "voice");
    const mac = voiceIn(dir, "anur");
    const connect = voiceIn(dir, "connect");
    await mac.setOn(true);
    await mac.fetchBehind();
    await connect.setOn(true);
    await connect.fetchBehind();
    expect(await exists(path.join(dir, "hear", "model.onnx"))).toBe(true);

    await mac.setOn(false);
    expect(await exists(path.join(dir, "hear", "model.onnx"))).toBe(true);
    expect(await connect.wasOn()).toBe(true);
    expect(await mac.wasOn()).toBe(false);

    await connect.setOn(false);
    expect(await exists(path.join(dir, "hear", "model.onnx"))).toBe(false);
  });

  it("finds the files another app fetched, and is ready without fetching", async () => {
    const dir = path.join(mkdtempSync(path.join(tmpdir(), "anur-voice-")), "voice");
    const mac = voiceIn(dir, "anur");
    await mac.setOn(true);
    await mac.fetchBehind();
    let fetched = 0;
    const counting = part("hear");
    const ready = counting.ready;
    counting.ready = async (d, fetching, stop) => {
      if (!(await exists(path.join(d, "hear", "model.onnx")))) fetched++;
      await ready(d, fetching, stop);
    };
    const connect = new Voice(dir, counting, part("turn"), part("speak"), undefined, "connect");
    await connect.setOn(true);
    await connect.fetchBehind();
    expect(fetched).toBe(0);
    expect(connect.status().hear).toBe("ready");
  });
});
