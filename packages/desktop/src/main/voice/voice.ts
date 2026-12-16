import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { bytesIn } from "./fetch-to.ts";
import type { HearingPart, SpeakingPart } from "./parts.ts";
import { hasSpeech, type Listener, type SpeechPart } from "./speech.ts";

export type VoicePart = "ready" | "getting" | "none";
/** `turn` is the surer model a turn is acted on: until it is here, the quick one hears turns too. */
export type VoiceStatus = { hear: VoicePart; speak: VoicePart; turn: VoicePart };
/** With the switch, and how much of the download is here (0 to 1) while it comes. */
export type VoiceNow = VoiceStatus & { on: boolean; progress: number | null };

/** The folder inside the voice folder noting which apps have voice on, one empty file each. */
const USERS = ".on";

/**
 * The one voice folder on a Mac, for Anur, Anur Dev and Anur Connect alike: where Anur
 * has always kept it, in its "Anur Desktop" profile (`appData` is ~/Library/Application Support).
 */
export const sharedVoiceDir = (appData: string) => path.join(appData, "Anur Desktop", "voice");

/** All of voice mode on disk, about: the models that hear, the runner, and the voice's model. */
export const VOICE_BYTES = 825_000_000;
/** Of that, Moonshine's: not fetched where macOS hears instead (hear-apple.ts). */
const MOONSHINE_BYTES = 63_000_000;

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
    /**
     * Where the parts keep their files: one folder for Anur, Anur Dev and Anur Connect
     * (`sharedVoiceDir`), so a computer fetches them once.
     */
    private readonly dir: string,
    /** The words as they come: quick, for the captions; and the turn until the other is here. */
    private readonly hearing: HearingPart,
    /** The turn that is acted on: slower and surer. */
    private readonly turn: HearingPart,
    private readonly speaking: SpeakingPart,
    /** Whether sound is a voice at all: without it, loudness decides as before. */
    private readonly speech?: SpeechPart,
    /** Which app this is, for the folder's note of who has voice on: "anur", "anur-dev", "connect". */
    private readonly who = "anur",
  ) {}

  /** The folder's notes of which apps have voice on: its files go only once none does. */
  private get users() {
    return path.join(this.dir, USERS);
  }

  /** Whether this app had voice on when it last ran, from the folder's note. */
  async wasOn(): Promise<boolean> {
    return readFile(path.join(this.users, this.who)).then(
      () => true,
      () => false,
    );
  }
  private speechReady = false;
  /** The open microphone's listener: one, kept while its sound keeps coming. */
  private live: Listener | null = null;

  status(): VoiceStatus {
    return this.now;
  }

  /** The status with the switch and, while files come, how far along they are by what is on disk. */
  async look(): Promise<VoiceNow> {
    const coming = this.on && Object.values(this.now).some((p) => p !== "ready");
    const all = VOICE_BYTES - (this.hearing.name === "apple-speech" ? MOONSHINE_BYTES : 0);
    const progress = coming ? Math.min(0.99, (await bytesIn(this.dir)) / all) : null;
    return { ...this.now, on: this.on, progress };
  }

  /** Switched on, its files are fetched; switched off, a fetch under way ends and they are removed. */
  async setOn(on: boolean): Promise<void> {
    if (on === this.on) return;
    this.on = on;
    if (on) {
      await mkdir(this.users, { recursive: true }).catch(() => undefined);
      await writeFile(path.join(this.users, this.who), "").catch(() => undefined);
      this.tries = 0;
      this.stop = new AbortController();
      void this.fetchBehind();
      return;
    }
    this.stop.abort();
    await this.getting?.catch(() => undefined);
    this.now = { hear: "none", speak: "none", turn: "none" };
    this.speechReady = false;
    this.live = null;
    await rm(path.join(this.users, this.who), { force: true }).catch(() => undefined);
    // Another app on this computer still has voice on: its files stay for it.
    if ((await readdir(this.users).catch(() => [] as string[])).length) return;
    // Each try can fail on a file still held open (Windows): what is left goes on the next off.
    await rm(this.dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => undefined);
    await mkdir(this.dir, { recursive: true }).catch(() => undefined);
  }

  /** Get both parts ready, once, behind everything else; safe to call again. */
  fetchBehind(): Promise<void> {
    if (!this.on) return Promise.resolve();
    this.getting ??= Promise.all([
      this.make("hear", this.hearing),
      this.makeSpeech(),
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

  /** Small and not shown in the status: until it is here, loudness stands in for it. */
  private async makeSpeech(): Promise<void> {
    try {
      await this.speech?.ready(this.dir, () => undefined, this.stop.signal);
      this.speechReady = !!this.speech && !this.stop.signal.aborted;
    } catch (e) {
      if (this.on) console.warn("Anur couldn't get silero-vad ready:", e);
    }
  }

  /**
   * How sure each 32 ms of the open microphone is a voice; null when that can't be told.
   * `fresh` is a microphone just opened: nothing heard before belongs to it.
   */
  async listen(pcm: Float32Array, fresh = false): Promise<number[] | null> {
    if (!this.speech || !this.speechReady) return null;
    if (fresh || !this.live) this.live = this.speech.listener(this.dir);
    return this.live(pcm).catch(() => null);
  }

  /** Voice mode was started: the models that hear are loaded now, not at the first words. */
  async warm(): Promise<void> {
    if (this.now.hear === "ready") await this.hearing.warm?.(this.dir).catch(() => undefined);
    if (this.now.turn === "ready") await this.turn.warm?.(this.dir).catch(() => undefined);
  }

  /** What was said, from sound at 16 kHz; empty when nothing was, or hearing isn't ready. */
  async hear(pcm: Float32Array, turn = false, soFar?: (words: string) => void): Promise<string> {
    if (this.now.hear !== "ready") return "";
    // No voice in it, no words: given a murmur, hearing makes them up ("Thank you.").
    if (this.speech && this.speechReady) {
      const sure = await this.speech
        .listener(this.dir)(pcm)
        .catch(() => null);
      if (sure && !hasSpeech(sure)) return "";
    }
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
