import { mkdir, rm } from "node:fs/promises";
import { bytesIn } from "./fetch-to.ts";
import type { HearingPart, SpeakingPart } from "./parts.ts";

export type VoicePart = "ready" | "getting" | "none";
/** `turn` is the surer model a turn is acted on: until it is here, the quick one hears turns too. */
export type VoiceStatus = { hear: VoicePart; speak: VoicePart; turn: VoicePart };
/** With the switch, and how much of the download is here (0 to 1) while it comes. */
export type VoiceNow = VoiceStatus & { on: boolean; progress: number | null };

/** All of voice mode on disk, about: both models that hear, the runner, and the voice's model. */
export const VOICE_BYTES = 401_000_000;

/**
 * Voice mode in the main process: one part that hears and one that speaks
 * (parts.ts), whichever they are. Their files are fetched behind the app once it is
 * switched on (`setOn`), never in the installer. Which parts: main/index.ts.
 */
export class Voice {
  private getting: Promise<void> | null = null;
  private tries = 0;
  private on = false;
  private stop = new AbortController();
  private now: VoiceStatus = { hear: "none", speak: "none", turn: "none" };

  constructor(
    /** Where the parts keep their files: a folder of the app's own. */
    private readonly dir: string,
    /** The words as they come: quick, for the captions; and the turn until the other is here. */
    private readonly hearing: HearingPart,
    /** The turn that is acted on: slower and surer. */
    private readonly turn: HearingPart,
    private readonly speaking: SpeakingPart,
  ) {}

  status(): VoiceStatus {
    return this.now;
  }

  /** The status with the switch and, while files come, how far along they are by what is on disk. */
  async look(): Promise<VoiceNow> {
    const coming = this.on && Object.values(this.now).some((p) => p !== "ready");
    const progress = coming ? Math.min(0.99, (await bytesIn(this.dir)) / VOICE_BYTES) : null;
    return { ...this.now, on: this.on, progress };
  }

  /** Switched on, its files are fetched; switched off, a fetch under way ends and they are removed. */
  async setOn(on: boolean): Promise<void> {
    if (on === this.on) return;
    this.on = on;
    if (on) {
      this.tries = 0;
      this.stop = new AbortController();
      void this.fetchBehind();
      return;
    }
    this.stop.abort();
    await this.getting?.catch(() => undefined);
    this.now = { hear: "none", speak: "none", turn: "none" };
    // Each try can fail on a file still held open (Windows): what is left goes on the next off.
    await rm(this.dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => undefined);
    await mkdir(this.dir, { recursive: true }).catch(() => undefined);
  }

  /** Get both parts ready, once, behind everything else; safe to call again. */
  fetchBehind(): Promise<void> {
    if (!this.on) return Promise.resolve();
    this.getting ??= Promise.all([
      this.make("hear", this.hearing),
      this.make("speak", this.speaking),
      // The larger model comes after: voice mode works on the quick one until it is here.
      this.make("turn", this.turn),
    ])
      .then(() => {
        // A fetch that failed (the network dropped) is tried again in a while, a few times.
        const missing = Object.values(this.now).includes("none");
        if (this.on && missing && this.tries++ < 5)
          setTimeout(() => void this.fetchBehind(), 30_000);
      })
      .finally(() => {
        this.getting = null;
      });
    return this.getting;
  }

  private async make(which: keyof VoiceStatus, part: HearingPart | SpeakingPart): Promise<void> {
    try {
      const stop = this.stop.signal;
      await part.ready(
        this.dir,
        () => {
          this.now = { ...this.now, [which]: "getting" };
        },
        stop,
      );
      if (!stop.aborted) this.now = { ...this.now, [which]: "ready" };
    } catch (e) {
      this.now = { ...this.now, [which]: "none" };
      if (!this.on) return;
      console.warn(`Anur couldn't get ${part.name} ready:`, e);
    }
  }

  /** What was said, from sound at 16 kHz; empty when nothing was, or hearing isn't ready. */
  async hear(pcm: Float32Array, turn = false, soFar?: (words: string) => void): Promise<string> {
    if (this.now.hear !== "ready") return "";
    const part = turn && this.now.turn === "ready" ? this.turn : this.hearing;
    return part.hear(this.dir, pcm, soFar);
  }

  /** The text as speech, each piece of sound as it is made; false when speaking isn't ready or failed. */
  async speak(text: string, piece: (wav: Buffer) => void, voice?: string): Promise<boolean> {
    if (this.now.speak !== "ready" || !text.trim()) return false;
    return this.speaking.speak(this.dir, text.trim().slice(0, 600), piece, voice).then(
      () => true,
      () => false,
    );
  }
}
