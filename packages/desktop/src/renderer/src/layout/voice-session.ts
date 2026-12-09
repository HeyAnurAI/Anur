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
import type { EventPayload } from "../../../shared/ipc-contract.ts";
import { anur } from "../bridge.ts";
import { toldWhat } from "./action-told.ts";
import { exactReader, learnedReader } from "./intent.ts";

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
  /** Keep a line that ran an action, and what it came to, in the session's chat. */
  note: (thread: string, said: string, did: string) => void;
  /** Mark these boxes as being worked on; none clears it. */
  working: (boxes: readonly string[]) => void;
};

/** The readers a spoken line is put to before the chat: the two that answer at once. */
const QUICK = [exactReader, learnedReader];
/** How long without sound ends a turn: long enough for a breath, short enough to feel heard. */
const PAUSE_MS = 800;
/** How often the words so far are heard again, for the caption. */
const CAPTION_MS = 450;
const TICK_MS = 40;
/** Small sounds that are not a turn of their own, and never an interruption. */
const BACKCHANNEL = new Set(
  "hey hi hello ok okay yeah yes yep yup mm mhm hmm hm uh um ah oh right sure cool nice great thanks got it i see".split(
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

/** Is what was heard over a reply the person's own words, or the reply leaking back in? */
export function interrupts(heard: string, reply: string): boolean {
  const said = new Set(words(reply));
  const own = real(heard).filter((w) => !said.has(w));
  // A real interruption brings words of its own: at least two, not the reply's and not "okay".
  return own.length >= 2;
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
  private turn = 0;

  // The reply being said.
  private thread: string | null = null;
  private awaitingThread: string | null = null;
  private replyText = "";
  private replyRest = "";
  private replyDone = true;
  private queue: string[] = [];
  private playing: AudioBufferSourceNode | null = null;
  /** The working word being said, apart from any reply. */
  private aside: AudioBufferSourceNode | null = null;
  private speakingTurn = 0;
  private echo = { sum: 0, n: 0, until: 0, gate: 0.05 };
  private overFor = 0;
  private checking = false;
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
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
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
      const names = (e as CustomEvent<{ names: string[] }>).detail.names;
      if (this.state.phase === "working" && names[0]) this.set({ box: names.join(", ") });
    };
    window.addEventListener("anur:action-ran", ran);
    this.offEvents = () => {
      offThread();
      window.removeEventListener("anur:action-ran", ran);
    };
    this.tick = setInterval(() => {
      this.onTick();
    }, TICK_MS);
    this.set({ on: true, phase: "listening", you: "", now: "", settled: 0, box: null });
    window.dispatchEvent(new CustomEvent("anur:voice-on"));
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
  }

  /** What the recording holds so far, as words. */
  private async hear(): Promise<string> {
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
      return (await anur.call("voice:hear", { pcm: btoa(bin) })).text.trim();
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
    // The room's own hum, learned while nobody speaks; speech is well above it.
    if (!this.spoke && level < this.floor * 2) this.floor = this.floor * 0.97 + level * 0.03;
    const loud = level > Math.max(0.015, this.floor * 3);
    if (loud) {
      this.loudFor += TICK_MS;
      this.lastLoud = now;
      if (this.loudFor >= 120) this.spoke = true;
    } else if (!this.spoke) this.loudFor = 0;
    if (!this.spoke) {
      // Long quiet: start the recording over, so a turn doesn't begin with a minute of nothing.
      if (now - this.recordingSince > 12_000) this.record();
      return;
    }
    if (now - this.lastLoud > PAUSE_MS) {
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
        this.lastHeard = text;
        this.set({ now: text, settled: after.slice(0, same).join(" ").length, you: "" });
      });
    }
  }

  /** The pause came: what was said is acted on, and the microphone goes on listening. */
  private async endTurn(): Promise<void> {
    const turn = ++this.turn;
    this.set({ phase: "working" });
    const line = await this.hear();
    this.record();
    if (turn !== this.turn) return;
    // A cough, or "okay" to no one, is not a message.
    if (!real(line).length) {
      this.set({ phase: "listening", now: "", settled: 0 });
      return;
    }
    this.set({ you: line, now: "", settled: 0, box: null });
    // Heard, and something is being done: said once if the answer isn't there in a moment.
    this.workingTimer = setTimeout(() => {
      if (turn === this.turn && this.state.phase === "working") {
        if (!this.state.now) this.set({ now: "Checking" });
        if (!this.state.muted) void this.play("Checking.", turn, false);
      }
    }, 2000);
    // Words Anur knows run at once. Anything else goes straight to the session's chat, whose agent
    // answers or runs the action itself (anur_run_action): one hop, not a reading and then an asking.
    const did = await toldWhat(line, QUICK);
    if (turn !== this.turn) return;
    if (did.taken) {
      this.host.working(did.boxes);
      const said = aloud(did.says);
      // Kept in the session's chat too, once there is one, so the whole conversation is there to read.
      if (this.thread) this.host.note(this.thread, line, said);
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

  /** More of the reply to say; `last` when nothing follows it. */
  private sayMore(text: string, last: boolean): void {
    const clean = spokenText(text);
    if (clean) {
      this.replyText += `${this.replyText ? " " : ""}${clean}`;
      const cut = sentencesIn(`${clean} `);
      this.queue.push(...cut.whole, ...(cut.rest.trim() ? [cut.rest.trim()] : []));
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
    this.echo = { sum: 0, n: 0, until: 0, gate: 0.05 };
    this.overFor = 0;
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
      .call("voice:speak", { text: text.slice(0, 600) })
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
      if (ofReply) {
        this.playing = node;
        // Its own leak past the echo canceller is measured as it starts; talking over it must be louder.
        if (this.echo.until === 0) this.echo.until = performance.now() + 400;
      }
      node.start();
    });
  }

  private speakTick(level: number, now: number): void {
    if (this.state.muted || !this.playing) return;
    if (now < this.echo.until) {
      this.echo.sum += level;
      this.echo.n += 1;
      return;
    }
    if (this.echo.n) {
      // Twice the leak, within what a voice at arm's length can reach.
      const leak = this.echo.sum / this.echo.n;
      this.echo.gate = Math.min(0.35, Math.max(0.03, leak * 2));
      this.echo.n = 0;
    }
    if (level > this.echo.gate) this.overFor += TICK_MS;
    else this.overFor = Math.max(0, this.overFor - TICK_MS / 2);
    if (this.overFor < 600 || this.checking) return;
    // Loud enough to be the person. Their own words, and more than "okay", make it an interruption.
    this.checking = true;
    const turn = this.speakingTurn;
    void this.hear().then((heard) => {
      this.checking = false;
      this.overFor = 0;
      if (turn !== this.speakingTurn || this.state.phase !== "speaking") return;
      if (!interrupts(heard, this.replyText)) return;
      // They are talking: it stops, and what they have said so far opens their turn.
      this.speakingTurn += 1;
      this.hush();
      this.queue = [];
      this.replyDone = true;
      this.host.working([]);
      this.spoke = true;
      this.lastLoud = performance.now();
      this.set({
        phase: "listening",
        you: "",
        now: heard,
        settled: heard.lastIndexOf(" "),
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
    this.record();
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
