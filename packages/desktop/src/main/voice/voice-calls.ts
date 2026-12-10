import { voiceNamed } from "../../shared/voices.ts";
import type { Voice, VoiceNow } from "./voice.ts";

/**
 * Voice mode's calls as the page makes them (shared/ipc-contract.ts `voice:*`): the
 * Mac app answers its windows with these, and Anur Connect its web map (voice-stdio.ts).
 */

const OFF: VoiceNow = { hear: "none", speak: "none", turn: "none", on: false, progress: null };

/** Sound at 16 kHz, one channel, 16-bit, from base64, as the page sends it. */
export function pcmFrom(base64: string): Float32Array {
  const bytes = Buffer.from(base64, "base64");
  const sound = new Float32Array(Math.floor(bytes.length / 2));
  for (let i = 0; i < sound.length; i++) sound[i] = bytes.readInt16LE(i * 2) / 32768;
  return sound;
}

export function voiceCalls(voice: () => Voice | null) {
  return {
    status: async (): Promise<VoiceNow> => (await voice()?.look()) ?? OFF,
    set: async ({ on }: { on: boolean }): Promise<VoiceNow> => {
      await voice()?.setOn(on);
      return (await voice()?.look()) ?? OFF;
    },
    warm: async (): Promise<Record<string, never>> => {
      await voice()?.warm();
      return {};
    },
    hear: async ({ pcm, turn }: { pcm: string; turn?: boolean | undefined }) => {
      const v = voice();
      if (!v) return { text: "" };
      return { text: await v.hear(pcmFrom(pcm), turn === true).catch(() => "") };
    },
    listen: async ({ pcm, fresh }: { pcm: string; fresh?: boolean | undefined }) => {
      const v = voice();
      if (!v) return { sure: null };
      return { sure: await v.listen(pcmFrom(pcm), fresh === true) };
    },
    speak: async ({ text, voice: name }: { text: string; voice?: string | undefined }) => {
      // One piece today; a part that streams gives several, and this call grows an event then.
      const pieces: Buffer[] = [];
      const v = voice();
      const ok = v ? await v.speak(text, (wav) => pieces.push(wav), voiceNamed(name)) : false;
      return { wav: ok && pieces[0] ? pieces[0].toString("base64") : null };
    },
  };
}
