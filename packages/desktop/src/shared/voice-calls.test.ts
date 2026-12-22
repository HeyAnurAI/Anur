import { remoteEngine, type EngineCall } from "@heyanurai/voice";
import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { VOICE_CALLS } from "../../../helper/src/protocol.ts";
import { ipcContract } from "./ipc-contract.ts";

/** What the engine answers to each call a conversation makes of it. */
const answers: Record<string, unknown> = {
  hear: { text: "yes" },
  listen: { sure: [0.9] },
  finished: { sure: 0.8 },
  speak: { wav: null },
};

/** Every call of a conversation's engine, each way it is made, as the page sends it. */
async function asked() {
  const calls: { name: string; args: unknown }[] = [];
  const engine = remoteEngine(((name: string, args: unknown) => {
    calls.push({ name, args });
    return Promise.resolve(answers[name]);
  }) as EngineCall);
  const pcm = new Int16Array(512);
  await engine.hear(pcm, {});
  await engine.hear(pcm, { turn: true });
  await engine.listen?.(pcm, {});
  await engine.listen?.(pcm, { fresh: true });
  await engine.finished?.({ ms: 1234.5 });
  await engine.speak("Hi.", {});
  await engine.speak("Hi.", { voice: "Harper" });
  return calls;
}

const channels: Partial<Record<string, { request: z.ZodType; response: z.ZodType }>> = ipcContract;

describe("voice mode's calls", () => {
  // One with no channel fails without a word: the conversation goes on, worse.
  it("each have a channel that takes them as the page sends them", async () => {
    const calls = await asked();
    expect(new Set(calls.map((c) => c.name))).toEqual(new Set(Object.keys(answers)));
    for (const { name, args } of calls) {
      const channel = channels[`voice:${name}`];
      expect(channel, `voice:${name}`).toBeDefined();
      expect(channel?.request.safeParse(args).error, `voice:${name}`).toBeUndefined();
      expect(channel?.response.safeParse(answers[name]).error, `voice:${name}`).toBeUndefined();
    }
  });

  it("are each one Connect answers for the web map", async () => {
    for (const { name } of await asked()) expect(VOICE_CALLS).toContain(name);
  });
});
