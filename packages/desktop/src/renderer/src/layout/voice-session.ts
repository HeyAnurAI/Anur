/**
 * A spoken conversation with the map: listening → (a pause) → working →
 * (the reply, a sentence at a time) → speaking → (it ends, or the person talks
 * over it) → listening. The microphone stays open for the whole session, so
 * nothing is pressed twice and the first words of a turn aren't lost to a
 * restart. Hearing and speaking themselves are the main process's (main/voice).
 * What was learned on the phone's voice mode is kept: the working word said
 * once, the reply said while it is still written, and an interruption that
 * must be loud enough and have words of its own.
 */
import { readVoicePicks } from "./voice-picks.ts";
import { loadVoice } from "../regions/voice-pref.ts";
import type { EventPayload } from "../../../shared/ipc-contract.ts";
import { anur } from "../bridge.ts";
import { seenNow } from "./action-match.ts";
import { toldWhat } from "./action-told.ts";
import { actionById, type ActionCall } from "./actions.ts";
import { exactReader, learnedReader } from "./intent.ts";
import { camera } from "./map-camera.ts";

export type VoicePhase = "listening" | "working" | "speaking";

export type VoiceState = {
  on: boolean;
  phase: VoicePhase;
  /** What the person said this turn, once the turn has ended. */
  you: string;
  /** The line under it: their words as they come, what is being done, or the reply being said. */
  now: string;
  /** How much of `now` is settled (said, or heard for sure); the rest shows faint. */
  settled: number;
  /** The box being worked on, by name. */
  box: string | null;
  muted: boolean;
  /** The microphone's level now, 0 to 1, for the bar's waves. */
  level: number;
};

export type VoiceHost = {
  /** Ask the agent, in the session's chat (`thread`) or a new one: gives the box it is about. */
  ask: (line: string, thread: string | null) => { box: string } | null;
  /** Keep a line that ran at once, and what it came to, in the session's chat: made if there is none yet. Gives the chat. */
  note: (thread: string | null, said: string, did: string) => Promise<string | null>;
  /** Mark these boxes as being worked on; none clears it. */
  working: (boxes: readonly string[]) => void;
};

/** The readers a spoken line is put to before the chat: the two that answer at once. */
const QUICK = [exactReader, learnedReader];
/**
 * What runs at once, without the agent: only what is about the app or the whole map and
 * needs nothing understood (zoom, the whole map, dark mode). Anything about a box goes to
 * the session's chat, whose agent has the conversation: "it" is then always the right box,
 * and a misheard name is put right by something that knows the map (Harshit, 2026-12-09).
 */
const appWide = (call: ActionCall) => actionById(call.id)?.target === "app";
/** How long without sound ends a turn: long enough for a breath, short enough to feel heard. */
const PAUSE_MS = 800;
/** How often the words so far are heard again, for the caption. */
const CAPTION_MS = 450;
/** The most sentences of a reply that are said aloud. */
const SAID_MOST = 2;
/** How often, while a reply is said, the microphone is listened to for the person talking over it. */
const OVER_MS = 500;
/** How long the words heard must stay the same to end a turn, where the sound itself never drops. */
const STILL_MS = 1300;
/** How much longer a line that stops mid-thought is waited on. */
const MID_MS = 1800;
const TICK_MS = 40;
/** Small sounds that are not a turn of their own, and never an interruption. */
const BACKCHANNEL = new Set(
  "hey hi hello ok okay yeah yes yep yup mm mhm hmm hm uh um ah oh right sure cool nice great thanks".split(
    " ",
  ),
);
const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}' ]+/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
const real = (s: string) => words(s).filter((w) => !BACKCHANNEL.has(w));
/** Sounds that are not words at all: alone, they are not a turn. "Yes" and "okay" are: they answer a question. */
const FILLER = new Set("um uh hmm hm mm mhm ah oh er erm".split(" "));
const said = (s: string) => words(s).filter((w) => !FILLER.has(w));
/** Words a sentence doesn't end on: heard last, the person is still going, however long the pause. */
const UNFINISHED = new Set(
  "about to the a an and or but of for with on in at from by into that which is are was my our your their this these so because if then than as like".split(
    " ",
  ),
);
/** A line that stops mid-thought: "tell me more about". */
export const unfinished = (line: string) => UNFINISHED.has(words(line).at(-1) ?? "");
/** One word that is no turn by itself: a scrap of something said over a reply, as "to". */
const scrap = (line: string) => words(line).length === 1 && unfinished(line);
/** Words that stop a reply by themselves. */
const STOPPERS = new Set("stop wait pause enough cancel quiet no".split(" "));

/**
 * What an action came to, as it is said: "Run sheet: done · Run sheet: high priority"
 * is "Run sheet, done and high priority."
 */
export function aloud(says: string): string {
  const parts = says
    .split(" · ")
    .map((p) => p.trim())
    .filter(Boolean);
  const by = new Map<string, string[]>();
  for (const p of parts) {
    const at = p.indexOf(": ");
    const [name, what] = at > 0 ? [p.slice(0, at), p.slice(at + 2)] : ["", p];
    by.set(name, [...(by.get(name) ?? []), what]);
  }
  return [...by]
    .map(([name, whats]) => {
      const all =
        whats.length > 1
          ? `${whats.slice(0, -1).join(", ")} and ${whats.at(-1) ?? ""}`
          : (whats[0] ?? "");
      return name ? `${name}, ${all}.` : `${all.replace(/[.]$/, "")}.`;
    })
    .join(" ");
}

const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        (row[j] ?? 0) + 1,
        (next[j - 1] ?? 0) + 1,
        (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    row = next;
  }
  return row[b.length] ?? 0;
}

/**
 * What was heard, with a box's name put right where the words sound like one and
 * aren't it: "weightless d-mail" on a map with Waitlist email. Only a name of
 * some length, starting with the same letter and mostly the same letters, so
 * ordinary words are left as they were heard.
 */
export function namesFixed(heard: string, names: readonly string[]): string {
  const spoken = heard.split(/\s+/).filter(Boolean);
  let best: { from: number; to: number; name: string; like: number } | null = null;
  for (const name of names) {
    const want = letters(name);
    const count = name.split(/\s+/).length;
    // Too short to guess at, or already said right.
    if (want.length < 8 || letters(heard).includes(want)) continue;
    for (const n of [count, count + 1, count - 1, count + 2])
      for (let from = 0; n > 0 && from + n <= spoken.length; from++) {
        const got = letters(spoken.slice(from, from + n).join(""));
        if (got[0] !== want[0]) continue;
        const byLetters = 1 - distance(got, want) / Math.max(got.length, want.length);
        // How it sounds, roughly: its consonants in order. "Weightless to humail" and
        // "waitlist email" share nearly all of theirs.
        const a = sounds(got);
        const b = sounds(want);
        const bySound = b.length >= 5 ? 1 - distance(a, b) / Math.max(a.length, b.length) : 0;
        const like = Math.max(byLetters, bySound >= 0.72 && byLetters >= 0.4 ? bySound : 0);
        if (like >= 0.58 && like > (best?.like ?? 0)) best = { from, to: from + n, name, like };
      }
  }
  if (!best) return heard;
  const end = /[.,!?]+$/.exec(spoken[best.to - 1] ?? "")?.[0] ?? "";
  return [...spoken.slice(0, best.from), best.name + end, ...spoken.slice(best.to)].join(" ");
}

/** A word's consonants in order, like sounds made one: what is left of a name when it is misheard. */
const sounds = (s: string) =>
  s
    .replace(/[aeiouyh]/g, "")
    .replace(/gh?/g, "")
    .replace(/[dt]+/g, "t")
    .replace(/[sz]+/g, "s")
    .replace(/[ckq]+/g, "k")
    .replace(/(.)\1+/g, "$1");

/** A reply as it should sound, not look: Markdown's marks, code and emoji out. */
export function spokenText(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_`#>|]+/g, "")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** The whole sentences at the start of `text`, and what is left after them. */
export function sentencesIn(text: string): { whole: string[]; rest: string } {
  const whole: string[] = [];
  let rest = text;
  for (;;) {
    const m = /^([\s\S]*?[.!?]["')\]]*)(\s+|$)/.exec(rest);
    if (!m?.[1] || (m[2] === "" && !/\n$/.test(text))) break;
    whole.push(m[1].trim());
    rest = rest.slice(m[0].length);
  }
  return { whole: whole.filter(Boolean), rest };
}

/**
 * Is what was heard over a reply the person's own words, or the reply leaking back in? What
 * leaks past the echo canceller is a rough hearing of the reply, so a word near one of the
 * reply's counts as the reply's.
 */
function ownWords(heard: string, reply: string): string[] {
  const said = words(reply);
  const near = (w: string) =>
    said.some((r) => r === w || (w.length >= 5 && r.length >= 5 && distance(w, r) <= 2));
  const own = real(heard).filter((w) => !near(w));
  return own;
}

export function interrupts(heard: string, reply: string): boolean {
  const own = ownWords(heard, reply);
  // A real interruption brings words of its own: at least two, not the reply's and not "okay";
  // or one that says so by itself, as "stop" and "wait" do.
  return own.length >= 2 || own.some((w) => STOPPERS.has(w));
}

export class VoiceSession {
  private state: VoiceState = {
    on: false,
    phase: "listening",
    you: "",
    now: "",
    settled: 0,
    box: null,
    muted: localStorage.getItem("anur.voice.muted") === "1",
    level: 0,
  };
  private readonly heard = new Set<() => void>();
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private decodeCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private tick: ReturnType<typeof setInterval> | null = null;
  private offEvents: (() => void) | null = null;

  // The turn being heard.
  private spoke = false;
  private loudFor = 0;
  private lastLoud = 0;
  private recordingSince = 0;
  private floor = 0.008;
  private captioning = false;
  private lastCaption = 0;
  private lastHeard = "";
  /** The turn heard ahead, from the moment the sound dropped (`at`, the last loud moment it follows). */
  private early: { at: number; heard: Promise<string> } | null = null;
  /** Since when the words heard have been the same, the loudest the turn has been, and when it began. */
  private sameSince = 0;
  private peak = 0;
  private spokeAt = 0;
  private turn = 0;

  // The reply being said.
  private thread: string | null = null;
  private awaitingThread: string | null = null;
  private replyText = "";
  private replyRest = "";
  private replyDone = true;
  private saidCount = 0;
  private queue: string[] = [];
  private playing: AudioBufferSourceNode | null = null;
  /** The working word being said, apart from any reply. */
  private aside: AudioBufferSourceNode | null = null;
  private checkingSound: AudioBuffer | null = null;
  private speakingTurn = 0;
  private checking = false;
  private lastOverCheck = 0;
  /** When the microphone last had sound in it while a reply was said. */
  private overAt = 0;
  /** When the person's own words were last heard under a reply. */
  private ownAt = 0;
  private workingTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly host: VoiceHost) {}

  get(): VoiceState {
    return this.state;
  }
  subscribe = (tell: () => void) => {
    this.heard.add(tell);
    return () => this.heard.delete(tell);
  };
  private set(next: Partial<VoiceState>) {
    this.state = { ...this.state, ...next };
    for (const tell of this.heard) tell();
  }

  async start(): Promise<void> {
    if (this.state.on) return;
    this.stream = await navigator.mediaDevices.getUserMedia({
      // The microphone doesn't turn itself up in the quiet: that made a silence sound like speech.
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: false,
      },
    });
    this.ctx = new AudioContext();
    this.decodeCtx = new AudioContext({ sampleRate: 16_000 });
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.ctx.createMediaStreamSource(this.stream).connect(this.analyser);
    this.record();
    const offThread = anur.on("thread:event", (e) => {
      this.threadEvent(e);
    });
    // An action the agent ran on the map: the bar names the box it acted on.
    const ran = (e: Event) => {
      const { names, ids } = (e as CustomEvent<{ names: string[]; ids: string[] }>).detail;
      if (this.state.phase !== "working" || !names[0]) return;
      this.set({ box: names.join(", ") });
      this.host.working(ids);
    };
    window.addEventListener("anur:action-ran", ran);
    this.offEvents = () => {
      offThread();
      window.removeEventListener("anur:action-ran", ran);
    };
    this.tick = setInterval(() => {
      this.onTick();
    }, TICK_MS);
    // A session is a chat of its own: what "it" meant last time is rarely what is meant now.
    this.thread = null;
    this.awaitingThread = null;
    this.set({ on: true, phase: "listening", you: "", now: "", settled: 0, box: null });
    window.dispatchEvent(new CustomEvent("anur:voice-on"));
    void readVoicePicks()
      .then((p) => (p ? anur.call("voice:warm", { agent: p.agent }) : null))
      .catch(() => undefined);
    void anur
      .call("voice:speak", { text: "Checking.", voice: loadVoice() })
      .then(async ({ wav }) => {
        if (!wav || !this.ctx) return;
        const bytes = Uint8Array.from(atob(wav), (c) => c.charCodeAt(0));
        this.checkingSound = await this.ctx.decodeAudioData(bytes.buffer);
      })
      .catch(() => undefined);
  }

  stop(): void {
    this.turn += 1;
    this.hush();
    if (this.tick) clearInterval(this.tick);
    if (this.workingTimer) clearTimeout(this.workingTimer);
    this.offEvents?.();
    if (this.recorder && this.recorder.state !== "inactive") this.recorder.stop();
    for (const t of this.stream?.getTracks() ?? []) t.stop();
    void this.ctx?.close();
    void this.decodeCtx?.close();
    this.stream = this.ctx = this.decodeCtx = this.analyser = this.recorder = null;
    this.tick = this.offEvents = null;
    this.host.working([]);
    this.set({ on: false, you: "", now: "", settled: 0, box: null, level: 0 });
  }

  toggleMute(): void {
    const muted = !this.state.muted;
    localStorage.setItem("anur.voice.muted", muted ? "1" : "0");
    this.set({ muted });
    // Muted mid-reply: it stops talking, and the words stay on screen.
    if (muted && this.state.phase === "speaking") this.endSpeaking();
  }

  /** A fresh recording on the open microphone: what is heard from here is the next turn. */
  private record(): void {
    if (!this.stream) return;
    if (this.recorder && this.recorder.state !== "inactive") this.recorder.stop();
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(this.stream);
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    recorder.start(200);
    this.recorder = recorder;
    this.chunks = chunks;
    this.recordingSince = performance.now();
    this.spoke = false;
    this.loudFor = 0;
    this.lastHeard = "";
    this.peak = 0;
    this.sameSince = performance.now();
  }

  /** What the recording holds so far, as words. */
  private async hear(turn = false): Promise<string> {
    const recorder = this.recorder;
    if (!recorder || !this.decodeCtx || !this.chunks.length) return "";
    try {
      const sound = await this.decodeCtx.decodeAudioData(
        await new Blob(this.chunks, { type: recorder.mimeType }).arrayBuffer(),
      );
      const f = sound.getChannelData(0);
      const pcm = new Int16Array(f.length);
      for (let i = 0; i < f.length; i++)
        pcm[i] = Math.max(-32768, Math.min(32767, Math.round((f[i] ?? 0) * 32767)));
      const bytes = new Uint8Array(pcm.buffer);
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000)
        bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const heard = (
        await anur.call("voice:hear", { pcm: btoa(bin), ...(turn ? { turn: true } : {}) })
      ).text.trim();
      // A box's name misheard is put right from the map.
      return namesFixed(
        heard,
        seenNow().boxes.map((x) => x.name),
      );
    } catch {
      // A recording too short to decode yet.
      return "";
    }
  }

  private level(): number {
    const a = this.analyser;
    if (!a) return 0;
    const buf = new Float32Array(a.fftSize);
    a.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const x of buf) sum += x * x;
    return Math.sqrt(sum / buf.length);
  }

  private onTick(): void {
    const level = this.level();
    const now = performance.now();
    if (Math.abs(level - this.state.level) > 0.004) this.set({ level: Math.min(1, level * 6) });
    if (this.state.phase === "listening") this.listenTick(level, now);
    else if (this.state.phase === "speaking") this.speakTick(level, now);
  }

  private listenTick(level: number, now: number): void {
    // The room's own hum: followed down at once and up slowly, so a fan, or a microphone
    // that turns itself up in the quiet, doesn't pass for a voice that never stops.
    if (level < this.floor) this.floor = this.floor * 0.5 + level * 0.5;
    else if (level < this.floor * 4) this.floor += (level - this.floor) * 0.004;
    this.peak = Math.max(this.peak, level);
    const loud = level > Math.max(0.01, this.floor * 2.2);
    if (loud) {
      this.loudFor += TICK_MS;
      this.lastLoud = now;
      if (this.loudFor >= 120 && !this.spoke) {
        this.spoke = true;
        this.spokeAt = now;
      }
    } else if (!this.spoke) this.loudFor = 0;
    if (!this.spoke) {
      // Sound that never rose clear of the hum may still be words: listened to, now and then.
      if (!this.captioning && now - this.lastCaption > 2000 && this.peak > this.floor * 1.5) {
        this.captioning = true;
        this.lastCaption = now;
        const turn = this.turn;
        void this.hear().then((text) => {
          this.captioning = false;
          if (turn !== this.turn || this.state.phase !== "listening" || this.spoke) return;
          if (said(text).length) {
            this.spoke = true;
            this.spokeAt = performance.now();
            this.lastLoud = performance.now();
          }
        });
      }
      // Long quiet: start the recording over, so a turn doesn't begin with a minute of nothing.
      if (now - this.recordingSince > 12_000 && !this.captioning) this.record();
      return;
    }
    // The sound has dropped: the turn's hearing starts now, so that if this is the pause it is
    // mostly done by the time the pause is long enough to act on. If they go on, it is dropped.
    if (now - this.lastLoud > 250 && this.early?.at !== this.lastLoud)
      this.early = { at: this.lastLoud, heard: this.hear(true) };
    // The turn ends at a pause in the sound; or when the words have stopped changing, which holds
    // in a noisy room where the sound never drops; or after half a minute, whatever is heard.
    const still = this.lastHeard !== "" && now - this.sameSince > STILL_MS;
    // Mid-thought ("tell me more about…"), a pause is a breath: it is given longer to go on.
    const wait = unfinished(this.lastHeard) ? PAUSE_MS + MID_MS : PAUSE_MS;
    if (
      now - this.lastLoud > wait ||
      (still && now - this.lastLoud > wait) ||
      (still && now - this.sameSince > STILL_MS + MID_MS) ||
      now - this.spokeAt > 30_000
    ) {
      void this.endTurn();
      return;
    }
    if (!this.captioning && now - this.lastCaption > CAPTION_MS) {
      this.captioning = true;
      this.lastCaption = now;
      const turn = this.turn;
      void this.hear().then((text) => {
        this.captioning = false;
        if (turn !== this.turn || this.state.phase !== "listening" || !text) return;
        // Heard again as more is said: only the words two hearings agree on show as settled.
        const before = this.lastHeard.split(" ");
        const after = text.split(" ");
        let same = 0;
        while (
          same < after.length - 1 &&
          before[same]?.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "") ===
            after[same]?.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")
        )
          same += 1;
        if (words(text).join(" ") !== words(this.lastHeard).join(" "))
          this.sameSince = performance.now();
        this.lastHeard = text;
        this.set({ now: text, settled: after.slice(0, same).join(" ").length, you: "" });
      });
    }
  }

  /** The pause came: what was said is acted on, and the microphone goes on listening. */
  private async endTurn(): Promise<void> {
    const turn = ++this.turn;
    this.set({ phase: "working" });
    const early = this.early;
    this.early = null;
    const line = early && early.at === this.lastLoud ? await early.heard : await this.hear(true);
    this.record();
    if (turn !== this.turn) return;
    // A cough or an "um" is not a message. "Yes" is: it may be the answer to what was just asked.
    if (!said(line).length || scrap(line)) {
      this.set({ phase: "listening", now: "", settled: 0 });
      return;
    }
    this.set({ you: line, now: "", settled: 0, box: null });
    // Something new was asked for: the camera follows again, though the map was moved by hand.
    camera().resume();
    // Heard, and something is being done: said once if the answer isn't there in a moment.
    this.workingTimer = setTimeout(() => {
      if (turn === this.turn && this.state.phase === "working") {
        if (!this.state.now) this.set({ now: "Checking" });
        if (!this.state.muted) this.sayChecking();
      }
    }, 1200);
    // Words Anur knows run at once. Anything else goes straight to the session's chat, whose agent
    // answers or runs the action itself (anur_run_action): one hop, not a reading and then an asking.
    const did = await toldWhat(line, QUICK, appWide);
    if (turn !== this.turn) return;
    if (did.taken) {
      this.host.working(did.boxes);
      const said = aloud(did.says);
      // Kept in the session's chat, which is made now if this is its first line: the whole
      // conversation is there to read, and the agent has it when it is next asked.
      void this.host.note(this.thread, line, said).then((chat) => {
        if (chat && !this.thread && this.state.on) this.thread = chat;
      });
      this.reply(said, true);
      return;
    }
    const asked = this.host.ask(line, this.thread);
    if (!asked) {
      this.reply("There's no map open to ask about.", true);
      return;
    }
    this.awaitingThread = line;
    this.replyText = this.replyRest = "";
    this.saidCount = 0;
    this.replyDone = false;
    this.set({ box: asked.box, now: "Checking" });
  }

  /** The agent's side of the session's chat: its steps, its words as they are written, its end. */
  private threadEvent(e: EventPayload<"thread:event">): void {
    if (!this.state.on) return;
    if (e.kind === "thread") {
      // The chat this session's question started is the one its later questions go to.
      if (this.awaitingThread !== null && !this.thread) {
        const asked = e.thread.items.findLast((i) => i.kind === "message" && i.role === "person");
        if (asked?.kind === "message" && asked.text.trim() === this.awaitingThread.trim())
          this.thread = e.thread.id;
      }
      if (e.thread.id !== this.thread || e.thread.busy || this.replyDone) return;
      // The turn is over: what wasn't said as it was written is said now.
      const last = e.thread.items.findLast((i) => i.kind === "message" && i.role === "agent");
      const all = last?.kind === "message" ? last.text : "";
      const left = this.replyText ? this.replyRest : all;
      this.replyRest = "";
      this.replyDone = true;
      this.awaitingThread = null;
      this.sayMore(left, true);
      return;
    }
    if (e.thread !== this.thread || this.replyDone) return;
    if (e.kind === "tool" && this.state.phase === "working") {
      this.set({ now: workingWord(e.title) });
      return;
    }
    if (e.kind === "text") {
      this.replyRest += e.text;
      const { whole, rest } = sentencesIn(spokenText(this.replyRest));
      if (!whole.length) return;
      this.replyRest = rest;
      this.sayMore(whole.join(" "), false);
    }
  }

  /**
   * "Checking", said at once: its sound is made when the session starts, so saying it doesn't
   * wait on the voice. Made on the spot it came a second after the word showed in the bar.
   */
  private sayChecking(): void {
    const ctx = this.ctx;
    const sound = this.checkingSound;
    if (!ctx || !sound) return;
    const node = ctx.createBufferSource();
    node.buffer = sound;
    node.connect(ctx.destination);
    node.onended = () => {
      if (this.aside === node) this.aside = null;
    };
    this.aside = node;
    node.start();
  }

  /** More of the reply to say; `last` when nothing follows it. */
  private sayMore(text: string, last: boolean): void {
    const clean = spokenText(text);
    if (clean) {
      if (this.saidCount < SAID_MOST) this.replyText += `${this.replyText ? " " : ""}${clean}`;
      const cut = sentencesIn(`${clean} `);
      // A reply is heard, not read: its first sentences are said, and the rest is in the chat.
      const more = [...cut.whole, ...(cut.rest.trim() ? [cut.rest.trim()] : [])].slice(
        0,
        Math.max(0, SAID_MOST - this.saidCount),
      );
      this.saidCount += more.length;
      this.queue.push(...more);
    }
    // Nothing to say and nothing coming: the floor goes straight back.
    if (!clean && last && !this.replyText) {
      this.endSpeaking();
      return;
    }
    if (this.state.phase !== "speaking") this.beginSpeaking();
  }

  /** A whole reply at once: what an action came to. */
  private reply(text: string, done: boolean): void {
    this.replyText = "";
    this.saidCount = 0;
    this.replyRest = "";
    this.replyDone = done;
    this.sayMore(text, done);
  }

  private beginSpeaking(): void {
    if (this.workingTimer) clearTimeout(this.workingTimer);
    // "Checking" isn't said over the answer.
    try {
      this.aside?.stop();
    } catch {
      // Already ended.
    }
    this.aside = null;
    const turn = ++this.speakingTurn;
    this.set({ phase: "speaking", now: this.replyText, settled: 0 });
    // What the microphone hears from here is either the reply leaking back, or the person talking over it.
    this.record();
    void this.drain(turn);
  }

  private async drain(turn: number): Promise<void> {
    let said = 0;
    while (turn === this.speakingTurn && this.state.phase === "speaking") {
      const next = this.queue.shift();
      if (next === undefined) {
        if (this.replyDone) break;
        await new Promise((r) => setTimeout(r, 60));
        continue;
      }
      const from = said;
      said += next.length + 1;
      if (this.state.muted) {
        // Not said aloud: shown, for about as long as it takes to read.
        this.set({ now: this.replyText, settled: said });
        await new Promise((r) => setTimeout(r, Math.min(2500, 350 + next.length * 28)));
        continue;
      }
      await this.play(next, turn, true, (part) => {
        this.set({ now: this.replyText, settled: Math.round(from + next.length * part) });
      });
    }
    if (turn === this.speakingTurn && this.state.phase === "speaking") this.endSpeaking();
  }

  /** One sentence as sound, through the speakers; resolves when it has been said, or cut off. */
  private async play(
    text: string,
    turn: number,
    ofReply: boolean,
    progress?: (part: number) => void,
  ): Promise<void> {
    const ctx = this.ctx;
    if (!ctx) return;
    const { wav } = await anur
      .call("voice:speak", { text: text.slice(0, 600), voice: loadVoice() })
      .catch(() => ({ wav: null }));
    if (!wav || !this.state.on || (ofReply && turn !== this.speakingTurn)) return;
    if (!ofReply && (turn !== this.turn || this.state.phase !== "working")) return;
    const bytes = Uint8Array.from(atob(wav), (c) => c.charCodeAt(0));
    const sound = await ctx.decodeAudioData(bytes.buffer).catch(() => null);
    if (!sound) return;
    await new Promise<void>((resolve) => {
      const node = ctx.createBufferSource();
      node.buffer = sound;
      node.connect(ctx.destination);
      const began = ctx.currentTime;
      const timer = progress
        ? setInterval(() => {
            progress(Math.min(1, (ctx.currentTime - began) / sound.duration));
          }, 80)
        : null;
      node.onended = () => {
        if (timer) clearInterval(timer);
        if (this.playing === node) this.playing = null;
        resolve();
      };
      if (!ofReply) this.aside = node;
      if (ofReply) this.playing = node;
      node.start();
    });
  }

  private speakTick(level: number, now: number): void {
    if (this.state.muted || !this.playing || this.checking) return;
    // Loudness can't tell the person from the reply coming back through the speakers (it was tried:
    // with real speakers nothing short of shouting got through). So when the microphone has sound in
    // it, what it holds is heard, by the surer model, and it is their words that interrupt: two of
    // their own, not the reply's and not "okay"; or "stop" or "wait" alone.
    if (level > Math.max(0.01, this.floor * 2.2)) this.overAt = now;
    if (now - this.overAt > 700 || now - this.lastOverCheck < OVER_MS) return;
    this.lastOverCheck = now;
    this.checking = true;
    const turn = this.speakingTurn;
    void this.hear(true).then((heard) => {
      this.checking = false;
      if (turn !== this.speakingTurn || this.state.phase !== "speaking") return;
      // A word of their own, though not enough to stop it: they may be starting as it ends.
      if (ownWords(heard, this.replyText).length) this.ownAt = performance.now();
      if (!interrupts(heard, this.replyText)) return;
      // They are talking: it stops, and what they have said so far opens their turn.
      this.speakingTurn += 1;
      this.hush();
      this.queue = [];
      this.replyDone = true;
      this.host.working([]);
      this.spoke = true;
      this.spokeAt = this.lastLoud = this.sameSince = performance.now();
      this.lastHeard = heard;
      this.set({
        phase: "listening",
        you: "",
        now: heard,
        settled: Math.max(0, heard.lastIndexOf(" ")),
        box: null,
      });
    });
  }

  private hush(): void {
    try {
      this.playing?.stop();
    } catch {
      // Already ended.
    }
    this.playing = null;
  }

  /** The reply is over, or was cut short: the floor is the person's again. */
  private endSpeaking(): void {
    this.speakingTurn += 1;
    this.hush();
    this.queue = [];
    this.host.working([]);
    // Talking as the reply ended: what they have said so far is kept, and is the start of their turn.
    const talking = performance.now() - this.ownAt < 1500;
    if (talking) {
      this.spoke = true;
      this.spokeAt = this.lastLoud = this.sameSince = performance.now();
    } else this.record();
    const said = this.replyText;
    this.set({ phase: "listening", settled: said.length, now: said });
    // The reply stays to be read a moment, then the bar is theirs.
    const turn = this.turn;
    setTimeout(() => {
      if (turn === this.turn && this.state.phase === "listening" && !this.spoke)
        this.set({ you: "", now: "", settled: 0, box: null });
    }, 2500);
  }
}

/** A step of the agent's as one word to show: "Read · notes.md" is "Reading". Never "Thinking". */
export function workingWord(step: string): string {
  const verb = (step.split(" · ")[0] ?? "").trim().toLowerCase();
  if (/^read|^open|^look/.test(verb)) return "Reading";
  if (/^search|^find|^grep|^glob/.test(verb)) return "Searching";
  if (/^writ|^edit|^creat|^updat/.test(verb)) return "Writing";
  if (/^run|^bash|^exec/.test(verb)) return "Running";
  if (/anur/.test(verb)) return "Updating the map";
  return "Checking";
}
