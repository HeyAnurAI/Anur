/**
 * Dictation into a message box: the microphone's words written there, nothing
 * sent and no agent asked. The same hearing as voice mode (main/voice): the
 * words as they come by the quick model, then each stretch heard again by the
 * surer one once it ends. A stretch ends at a pause, and always before the
 * thirty seconds the surer model takes at once.
 */
import { anur } from "../bridge.ts";

/** How often the words so far are heard again, as they are said. */
const CAPTION_MS = 700;
/** A stretch this long ends at the next pause. */
const STRETCH_MS = 10_000;
/** A stretch ends here whatever is being said: the surer model hears thirty seconds at most. */
const STRETCH_MAX_MS = 26_000;
/** How long without sound is a pause. */
const PAUSE_MS = 500;
const TICK_MS = 100;
/** How loud counts as sound, of the microphone's full range. */
const LOUD = 0.012;

type Stretch = { recorder: MediaRecorder; chunks: Blob[]; since: number; at: number };

/** The stretches' words in order, as one line. */
export const dictated = (stretches: readonly string[]): string =>
  stretches
    .map((s) => s.trim())
    .filter(Boolean)
    .join(" ");

/** Whether a stretch should end now: at a pause once it is long enough, or at its limit. */
export const stretchEnds = (lastedMs: number, quietMs: number): boolean =>
  lastedMs >= STRETCH_MAX_MS || (lastedMs >= STRETCH_MS && quietMs >= PAUSE_MS);

export class Dictation {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private decodeCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private tick: ReturnType<typeof setInterval> | null = null;
  private now: Stretch | null = null;
  /** Each stretch's words, the latest heard of it. */
  private readonly words: string[] = [];
  private lastLoud = 0;
  private lastCaption = 0;
  private captioning = false;
  /** Stretches being heard for sure: stop waits for them. */
  private readonly settling = new Set<Promise<void>>();
  private over = false;

  constructor(
    /** Everything dictated so far, each time it changes. */
    private readonly tell: (words: string) => void,
  ) {}

  /** Opens the microphone; rejects when it can't be. */
  async start(): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: false,
      },
    });
    if (this.over) {
      this.close();
      return;
    }
    this.ctx = new AudioContext();
    this.decodeCtx = new AudioContext({ sampleRate: 16_000 });
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.ctx.createMediaStreamSource(this.stream).connect(this.analyser);
    this.lastLoud = performance.now();
    this.begin();
    this.tick = setInterval(() => {
      this.onTick();
    }, TICK_MS);
  }

  /** Ends it: resolves once the last stretch has been heard for sure. With `drop`, at once. */
  async stop(drop = false): Promise<void> {
    if (this.over) return;
    this.over = true;
    if (this.tick) clearInterval(this.tick);
    this.tick = null;
    const last = this.now;
    this.now = null;
    if (last && !drop) this.settle(last);
    else if (last && last.recorder.state !== "inactive") last.recorder.stop();
    if (!drop) await Promise.all(this.settling);
    this.close();
  }

  private close(): void {
    for (const t of this.stream?.getTracks() ?? []) t.stop();
    void this.ctx?.close();
    void this.decodeCtx?.close();
    this.stream = this.ctx = this.decodeCtx = this.analyser = null;
  }

  /** A fresh recording on the open microphone: the next stretch. */
  private begin(): void {
    if (!this.stream) return;
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(this.stream);
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    recorder.start(200);
    this.words.push("");
    this.now = { recorder, chunks, since: performance.now(), at: this.words.length - 1 };
  }

  private onTick(): void {
    const s = this.now;
    if (!s || !this.analyser) return;
    const now = performance.now();
    const data = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(data);
    let sum = 0;
    for (const x of data) sum += x * x;
    if (Math.sqrt(sum / data.length) > LOUD) this.lastLoud = now;
    if (stretchEnds(now - s.since, now - this.lastLoud)) {
      // The next stretch is being recorded before this one stops: no word falls between them.
      this.begin();
      this.settle(s);
      return;
    }
    if (this.captioning || now - this.lastCaption < CAPTION_MS) return;
    this.captioning = true;
    this.lastCaption = now;
    void this.hear(s, false).then((heard) => {
      this.captioning = false;
      // Only while it is still the stretch being said: the surer hearing of it isn't written over.
      if (heard && this.now === s) this.say(s.at, heard);
    });
  }

  /** The stretch ended: all of it heard by the surer model, in place of the words so far. */
  private settle(s: Stretch): void {
    const done = new Promise<void>((resolve) => {
      s.recorder.onstop = () => {
        void this.hear(s, true).then((heard) => {
          this.say(s.at, heard);
          resolve();
        });
      };
      if (s.recorder.state === "inactive") s.recorder.onstop(new Event("stop"));
      else s.recorder.stop();
    });
    this.settling.add(done);
    void done.then(() => this.settling.delete(done));
  }

  private say(at: number, heard: string): void {
    if (this.words[at] === heard) return;
    this.words[at] = heard;
    this.tell(dictated(this.words));
  }

  /** What a stretch holds so far, as words: quickly, or for sure (`turn`). */
  private async hear(s: Stretch, turn: boolean): Promise<string> {
    const ctx = this.decodeCtx;
    if (!ctx || !s.chunks.length) return "";
    try {
      const sound = await ctx.decodeAudioData(
        await new Blob(s.chunks, { type: s.recorder.mimeType }).arrayBuffer(),
      );
      const f = sound.getChannelData(0);
      const pcm = new Int16Array(f.length);
      for (let i = 0; i < f.length; i++)
        pcm[i] = Math.max(-32768, Math.min(32767, Math.round((f[i] ?? 0) * 32767)));
      const bytes = new Uint8Array(pcm.buffer);
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000)
        bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return (
        await anur.call("voice:hear", { pcm: btoa(bin), ...(turn ? { turn: true } : {}) })
      ).text.trim();
    } catch {
      return "";
    }
  }
}
