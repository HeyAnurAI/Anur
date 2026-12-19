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
import { localCommand } from "./voice-local.ts";
import { FILLERS, faster, fillerShown, fillerSpeed, nextFiller } from "./voice-fillers.ts";
import { setVoiceChat } from "./voice-chat.ts";
import { Heard } from "./voice-heard.ts";
import { TurnTiming } from "./voice-timing.ts";
import tapUrl from "./voice-tap.worklet.js?url&no-inline";
import { runsAsTask, taskReader } from "./task-told.ts";
import { readVoicePicks } from "./voice-picks.ts";
import { loadVoice } from "../regions/voice-pref.ts";
import type { AgentId } from "../../../shared/agents.ts";
import type { EventPayload } from "../../../shared/ipc-contract.ts";
import { anur } from "../bridge.ts";
import { track } from "../usage.ts";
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
  /** The microphone is off: voice mode is on, but nothing is heard until it is turned back on. */
  micOff: boolean;
  /** Who answers, when it isn't voice's own agent (voice-picks.ts). Never set now: voice always answers on its own. */
  who: { agent: AgentId; label: string } | null;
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
const QUICK = [exactReader, taskReader, learnedReader];
/**
 * What runs at once, without the agent: only what is about the app or the whole map and
 * needs nothing understood (zoom, the whole map, dark mode). Anything about a box goes to
 * the session's chat, whose agent has the conversation: "it" is then always the right box,
 * and a misheard name is put right by something that knows the map (Harshit, 2026-12-09).
 */
const appWide = (call: ActionCall) =>
  actionById(call.id)?.target === "app" ||
  // Execute on a task is always a run, started here: not left to whether the agent delegates.
  (call.id === "box.execute" && runsAsTask(call.targets, seenNow()));
/** How long without sound ends a turn: long enough for a breath, short enough to feel heard. */
const PAUSE_MS = 800;
/** How often the words so far are heard again, for the caption. */
const CAPTION_MS = 450;
/** How often, while a reply is said, the microphone is listened to for the person talking over it. */
const OVER_MS = 500;
/** How long the words heard must stay the same to end a turn, where the sound itself never drops. */
const STILL_MS = 1300;
/** How long the room has been quiet before word of a run is said. */
const NEWS_QUIET_MS = 1500;
/** How long with nothing said before the microphone is switched off. */
const IDLE_OFF_MS = 300_000;
/** Sound with nobody's voice in it for this long ends a turn, however loud it is. */
const VOICELESS_MS = 700;
/** How much of the recording is heard when checking whether the person is talking over a reply. */
const OVER_TAIL_S = 4;
/** Anur's voice while the person may be talking over it, of its full loudness. */
const DUCKED = 0.3;
/** How loud a chime is: under the voice, never startling. */
const CHIME = 0.045;
/** How long after a reply is talked over its rest is still said, if nothing real followed. */
const RESUME_MS = 8000;
/** How much longer a line that stops mid-thought is waited on. */
const MID_MS = 1800;
const TICK_MS = 40;

/**
 * The meter's level for the mic's sound, or null when the meter would barely move: it was
 * compared unscaled against the scaled level, so voice state changed every tick (2026-12-10).
 */
export function levelShown(raw: number, was: number): number | null {
  const shown = Math.min(1, raw * 6);
  return Math.abs(shown - was) > 0.02 ? shown : null;
}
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
/** Verbs these words finish instead of leaving open: "zoom in", "carry on". */
const WITH = new Set(
  "zoom go turn switch carry hold move log sign fill check drill come scroll keep".split(" "),
);
/** A line that stops mid-thought: "tell me more about". "Zoom in" and "delete that" don't. */
export const unfinished = (line: string) => {
  const said = words(line);
  const last = said.at(-1) ?? "";
  if (!UNFINISHED.has(last)) return false;
  if (WITH.has(said.at(-2) ?? "")) return false;
  // A short order that ends on what it points at: "expand this", "undo that".
  return !((last === "this" || last === "that" || last === "these") && said.length <= 4);
};
/** One word that is no turn by itself: a scrap of something said over a reply, as "to". */
const scrap = (line: string) => words(line).length === 1 && unfinished(line);
/** What the turn's hearing makes up from faint noise: believed only when the captions heard words too. */
const MADE_UP = new Set(
  "thank you|thanks|thank you very much|thanks for watching|thank you for watching|okay|ok|bye|goodbye|you|so".split(
    "|",
  ),
);
export const madeUp = (line: string) => MADE_UP.has(words(line).join(" "));
/** A reply's closing word after its step: "Done.", "OK." */
export const closing = (text: string) => /^\s*(done|ok|okay)?[.!]?\s*$/i.test(text);
/** Words that stop a reply by themselves. */
const STOPPERS = new Set("stop wait pause enough cancel quiet no".split(" "));
/** What a person says to mean "that's all I needed": it stops a reply, though its words are common ones. */
const HEARD_ENOUGH = ["got it", "understood", "i understand", "that's enough", "makes sense"];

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
  return (
    text
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/[*_`#>|]+/g, "")
      .replace(/\p{Extended_Pictographic}/gu, "")
      // Status and plan signs that aren't emoji, so they're never read aloud (38.29, 38.18).
      .replace(/[◌◐⇉]/gu, "")
      .replace(/\s+/g, " ")
      .trim()
  );
}

/**
 * A reply's first clause, when it is long enough to say on its own: up to a comma, colon,
 * semicolon or dash with at least four words before it and the next word begun. Said before
 * its sentence ends, the reply starts sooner; null when `text` has none yet.
 */
export function firstClause(text: string): { clause: string; rest: string } | null {
  for (const m of text.matchAll(/[,;:\u2013\u2014](?=\s+\S)/g)) {
    const clause = text.slice(0, m.index + 1).trim();
    if (clause.split(/\s+/).length >= 4)
      return { clause, rest: text.slice(m.index + 1).trimStart() };
  }
  return null;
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
  // "Thank you." is what hearing makes of the reply's own echo: it stops nothing.
  if (madeUp(heard)) return false;
  // "Got it" stops it, unless those are the reply's own words coming back.
  const line = ` ${words(heard).join(" ")} `;
  const replyLine = ` ${words(reply).join(" ")} `;
  if (HEARD_ENOUGH.some((p) => line.includes(` ${p} `) && !replyLine.includes(` ${p} `)))
    return true;
  const own = ownWords(heard, reply);
  // A real interruption brings words of its own: at least two, not the reply's and not "okay";
  // or one that says so by itself, as "stop" and "wait" do.
  return own.length >= 2 || own.some((w) => STOPPERS.has(w));
}

let answering = false;
/** Voice mode is working on a request or saying its answer: the bar is where that is told. */
export const voiceAnswering = () => answering;

export class VoiceSession {
  private state: VoiceState = {
    on: false,
    phase: "listening",
    you: "",
    now: "",
    settled: 0,
    box: null,
    muted: localStorage.getItem("anur.voice.muted") === "1",
    micOff: false,
    who: null,
  };
  private readonly heard = new Set<() => void>();
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  /** When the person last said something, or the microphone was opened: quiet since then closes it. */
  private idleAt = 0;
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
  /**
   * The turn under way in the session's chat is the one this session asked: its line is the
   * chat's last. A chat gone on in may still be answering something earlier, and that is not
   * this session's to say.
   */
  private mine = false;
  private replyText = "";
  private replyRest = "";
  private replyDone = true;
  private queue: string[] = [];
  private playing: AudioBufferSourceNode | null = null;
  /** The working word being said, apart from any reply. */
  private aside: AudioBufferSourceNode | null = null;
  /** The fillers' sounds (voice-fillers.ts), made as the session starts; null until one is. */
  private fillerSounds: (AudioBuffer | null)[] = [];
  /** This turn's filler, and the one said last, which isn't said again straight after. */
  private filler = 0;
  private lastFiller: number | null = null;
  private speakingTurn = 0;
  private checking = false;
  private lastOverCheck = 0;
  /** When the microphone last had sound in it while a reply was said. */
  private overAt = 0;
  /** When the sound over the reply began, after a quiet: where the person's words start. */
  private overFrom = 0;
  /** What the turn is heard from: after an interruption, its words, not what was said before it. */
  private keepFrom = 0;
  /** When the person's own words were last heard under a reply. */
  private ownAt = 0;
  private workingTimer: ReturnType<typeof setTimeout> | null = null;
  /** Word of runs that ended, waiting to be said: never over the person or a reply. */
  private news: string[] = [];
  private offNews: (() => void) | null = null;
  /** What Anur's voice goes through: turned down while the person may be talking over it. */
  private out: GainNode | null = null;
  /** The reply last said, for "say that again". */
  private lastSaid = "";
  /** What was left of a reply when it was talked over: said after all if nothing real followed. */
  private cut: { rest: string[]; at: number } | null = null;

  /** The microphone's sound on its way to the voice detector, and what is waiting to go. */
  private tap: AudioWorkletNode | null = null;
  private tapSource: MediaStreamAudioSourceNode | null = null;
  private tapReady: Promise<void> | null = null;
  private waiting: { sound: Float32Array; at: number }[] = [];
  private asking = false;
  private fresh = true;
  private readonly heardBy = new Heard();

  /** Something is being typed in the bar. */
  private typing = false;
  /** The session's first question was stopped before its chat was known: stopped when it is. */
  private stopFirst = false;
  private stoppedLine = "";
  /** While it works: whether the person has spoken, and when they last were. */
  private overWork = { spoke: false, at: 0, checking: false };

  /** Sentences' sounds, being made or made, until each is said. */
  private readonly sounds = new Map<string, Promise<AudioBuffer | null>>();
  /** Words of this reply were said before a step of it ran. */
  private saidAhead = false;
  /** Where this turn's time went: one line in the console when its answer starts. */
  private readonly timing = new TurnTiming();
  /** When voice mode came on, and the replies it has spoken since, for its usage events. */
  private voiceSince: number | null = null;
  private replies = 0;

  constructor(private readonly host: VoiceHost) {}

  get(): VoiceState {
    return this.state;
  }
  subscribe = (tell: () => void) => {
    this.heard.add(tell);
    return () => this.heard.delete(tell);
  };
  /** The mic's level for the meter, apart from the state: it changes many times a second. */
  private meter = 0;
  private readonly meters = new Set<(level: number) => void>();
  onLevel = (tell: (level: number) => void) => {
    this.meters.add(tell);
    tell(this.meter);
    return () => {
      this.meters.delete(tell);
    };
  };
  private meterTo(level: number) {
    if (level === this.meter) return;
    this.meter = level;
    for (const tell of this.meters) tell(level);
  }

  private set(next: Partial<VoiceState>) {
    // Nothing new: no update, so the bar isn't drawn again for it.
    if ((Object.keys(next) as (keyof VoiceState)[]).every((k) => Object.is(this.state[k], next[k])))
      return;
    this.state = { ...this.state, ...next };
    answering = this.state.on && this.state.phase !== "listening";
    for (const tell of this.heard) tell();
  }

  /**
   * `thread`: the chat to go on in, when voice mode is started from one open in the side panel,
   * whose agent already has the conversation; it answers on voice's own agent from here.
   * Without one, the session's chat is made by its first line.
   */
  async start(thread: string | null = null): Promise<void> {
    if (this.state.on) return;
    this.ctx = new AudioContext();
    this.decodeCtx = new AudioContext({ sampleRate: 16_000 });
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.out = this.ctx.createGain();
    this.out.connect(this.ctx.destination);
    await this.openMic();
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
    // A session is a chat of its own, unless it was started from one: what "it" meant last
    // time is rarely what is meant now.
    this.chatIs(thread);
    this.awaitingThread = null;
    this.voiceSince = performance.now();
    this.replies = 0;
    track("voice.started", {});
    this.set({
      on: true,
      phase: "listening",
      you: "",
      now: "",
      settled: 0,
      box: null,
      micOff: false,
    });
    const onNews = (e: Event) => {
      const line = (e as CustomEvent<string>).detail;
      if (this.state.on && line) this.news.push(line);
    };
    window.addEventListener("anur:voice-news", onNews);
    this.offNews = () => {
      window.removeEventListener("anur:voice-news", onNews);
    };
    window.dispatchEvent(new CustomEvent("anur:voice-on"));
    void readVoicePicks()
      .then((p) =>
        p
          ? anur.call("voice:warm", {
              agent: p.agent,
              // A chat gone on in takes voice's agent, model and thinking level now.
              ...(thread ? { thread, options: p.options } : {}),
            })
          : null,
      )
      .catch(() => undefined);
    void this.makeFillers();
  }

  /** The microphone opened, and a fresh recording begun on it. */
  private async openMic(): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({
      // The microphone doesn't turn itself up in the quiet: that made a silence sound like speech.
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: false,
      },
    });
    if (!this.ctx || !this.analyser) return;
    this.source = this.ctx.createMediaStreamSource(this.stream);
    this.source.connect(this.analyser);
    this.idleAt = performance.now();
    this.record();
    void this.openTap();
  }

  /** The open microphone given to the voice detector as it comes. Without it, loudness decides. */
  private async openTap(): Promise<void> {
    const ctx = this.decodeCtx;
    const stream = this.stream;
    if (!ctx || !stream) return;
    try {
      this.tapReady ??= ctx.audioWorklet.addModule(tapUrl);
      await this.tapReady;
      if (this.stream !== stream) return;
      this.tapSource = ctx.createMediaStreamSource(stream);
      this.tap = new AudioWorkletNode(ctx, "voice-tap", { numberOfOutputs: 0 });
      this.fresh = true;
      this.waiting = [];
      this.tap.port.onmessage = (e: MessageEvent<Float32Array>) => {
        this.waiting.push({ sound: e.data, at: performance.now() });
        if (this.waiting.length >= 3) void this.askVoice();
      };
      this.tapSource.connect(this.tap);
    } catch {
      this.tapReady = null;
    }
  }

  private async askVoice(): Promise<void> {
    if (this.asking) return;
    this.asking = true;
    // At most two seconds of it: after a longer stall, the newest sound is what matters.
    const frames = this.waiting.splice(0).slice(-64);
    const pcm = new Int16Array(frames.length * 512);
    frames.forEach(({ sound }, n) => {
      for (let i = 0; i < sound.length; i++)
        pcm[n * 512 + i] = Math.max(-32768, Math.min(32767, Math.round((sound[i] ?? 0) * 32767)));
    });
    const bytes = new Uint8Array(pcm.buffer);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000)
      bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const fresh = this.fresh;
    this.fresh = false;
    const { sure } = await anur
      .call("voice:listen", { pcm: btoa(bin), ...(fresh ? { fresh: true } : {}) })
      .catch(() => ({ sure: null }));
    this.asking = false;
    if (sure)
      this.heardBy.add(
        frames.map((f) => f.at),
        sure,
        performance.now(),
      );
  }

  /** The microphone let go of, so nothing is heard and the system shows it is off. */
  private closeMic(): void {
    if (this.recorder && this.recorder.state !== "inactive") this.recorder.stop();
    for (const t of this.stream?.getTracks() ?? []) t.stop();
    this.source?.disconnect();
    this.tapSource?.disconnect();
    if (this.tap) this.tap.port.onmessage = null;
    this.tap = this.tapSource = null;
    this.waiting = [];
    this.heardBy.clear();
    this.stream = this.source = this.recorder = null;
    this.chunks = [];
    this.spoke = false;
    this.early = null;
  }

  /**
   * The microphone off or on, voice mode staying: to talk to someone else with the map
   * open. Anur still says what it has to (a run that ended); it just doesn't listen.
   */
  async toggleMic(): Promise<void> {
    if (!this.state.on) return;
    if (this.state.micOff) {
      await this.openMic();
      this.chime("mic-on");
      this.set({ micOff: false, you: "", now: "", settled: 0 });
      return;
    }
    this.chime("mic-off");
    this.closeMic();
    this.set({ micOff: true, you: "", now: "", settled: 0 });
    this.meterTo(0);
  }

  stop(): void {
    this.offNews?.();
    this.offNews = null;
    this.news = [];
    if (this.state.on) window.dispatchEvent(new CustomEvent("anur:voice-off"));
    // Its question still being answered: that turn ends with voice mode, as the bar's stop ends
    // it. Left running, a session started again on the same chat would wait behind it.
    if (this.state.on && !this.replyDone && this.thread)
      void anur.call("thread:stop", { thread: this.thread }).catch(() => undefined);
    setVoiceChat(null);
    // Nothing of this session's answer is left for the next one to say.
    this.replyDone = true;
    this.replyText = this.replyRest = "";
    this.queue = [];
    this.awaitingThread = null;
    this.mine = false;
    this.stopFirst = false;
    this.saidAhead = false;
    this.speakingTurn += 1;
    this.turn += 1;
    this.hush();
    if (this.tick) clearInterval(this.tick);
    if (this.workingTimer) clearTimeout(this.workingTimer);
    this.offEvents?.();
    this.closeMic();
    void this.ctx?.close();
    void this.decodeCtx?.close();
    this.ctx = this.decodeCtx = this.analyser = this.out = null;
    this.tapReady = null;
    this.cut = null;
    this.tick = this.offEvents = null;
    this.host.working([]);
    if (this.voiceSince !== null)
      track("voice.ended", {
        ms: Math.round(performance.now() - this.voiceSince),
        turns: this.replies,
      });
    this.voiceSince = null;
    this.set({ on: false, you: "", now: "", settled: 0, box: null, who: null });
    this.meterTo(0);
  }

  /** The session's chat, known: said too to what follows that chat's work (voice-chat.ts). */
  private chatIs(thread: string | null): void {
    this.thread = thread;
    setVoiceChat(thread);
  }

  /** Who answers in the chat this session goes on in, once that is worked out; null for voice's own. */
  setWho(who: { agent: AgentId; label: string } | null): void {
    if (this.state.on) this.set({ who });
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
    this.keepFrom = 0;
    this.spoke = false;
    this.loudFor = 0;
    this.lastHeard = "";
    this.peak = 0;
    this.sameSince = performance.now();
  }

  /** What the recording holds so far, as words. */
  private async hear(turn = false, /** Only the last seconds of it. */ tail = 0): Promise<string> {
    const recorder = this.recorder;
    if (!recorder || !this.decodeCtx || !this.chunks.length) return "";
    try {
      const sound = await this.decodeCtx.decodeAudioData(
        await new Blob(this.chunks, { type: recorder.mimeType }).arrayBuffer(),
      );
      const all = sound.getChannelData(0);
      const skip =
        this.keepFrom > this.recordingSince
          ? Math.round(((this.keepFrom - this.recordingSince) / 1000) * sound.sampleRate)
          : 0;
      const f = tail
        ? all.subarray(Math.max(0, all.length - tail * sound.sampleRate))
        : all.subarray(Math.min(skip, all.length));
      const pcm = new Int16Array(f.length);
      for (let i = 0; i < f.length; i++)
        pcm[i] = Math.max(-32768, Math.min(32767, Math.round((f[i] ?? 0) * 32767)));
      const bytes = new Uint8Array(pcm.buffer);
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000)
        bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const from = performance.now();
      const heard = (
        await anur.call("voice:hear", { pcm: btoa(bin), ...(turn ? { turn: true } : {}) })
      ).text.trim();
      if (turn) {
        const ms = Math.round(performance.now() - from);
        const audioMs = Math.round((f.length / sound.sampleRate) * 1000);
        console.info(
          `[voice] ${(audioMs / 1000).toFixed(1)}s of sound heard in ${(ms / 1000).toFixed(1)}s`,
        );
        track("perf.hear", { ms, audio_ms: audioMs });
      }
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
    const shown = levelShown(level, this.meter);
    if (shown !== null) this.meterTo(shown);
    if (this.state.phase === "listening") this.listenTick(level, now);
    else if (this.state.phase === "speaking") this.speakTick(level, now);
    else this.workTick(level, now);
  }

  /**
   * While it works, only "stop" and "never mind" are listened for: it understood wrong, and
   * the person says so. Anything else said then is not a new request.
   */
  private workTick(level: number, now: number): void {
    if (this.state.micOff || this.overWork.checking) return;
    const voice = this.heardBy.answering(now)
      ? this.heardBy.voiceWithin(now, 200)
      : level > Math.max(0.01, this.floor * 2.2);
    if (voice) this.overWork = { spoke: true, at: now, checking: false };
    if (!this.overWork.spoke || now - this.overWork.at < 500) return;
    this.overWork = { spoke: false, at: 0, checking: true };
    const turn = this.turn;
    void this.hear(true, OVER_TAIL_S).then((heard) => {
      this.overWork.checking = false;
      if (turn !== this.turn || this.state.phase !== "working") return;
      if (localCommand(heard) === "quiet") this.cancel();
    });
  }

  private listenTick(level: number, now: number): void {
    // A run ended: said in a quiet moment, when nobody is mid-sentence and no answer is on its way.
    if (this.news.length && !this.spoke && this.replyDone && now - this.lastLoud > NEWS_QUIET_MS) {
      const said = this.news.splice(0).join(" ");
      this.turn += 1;
      this.set({ you: "", box: null });
      this.reply(said, true);
      return;
    }
    if (this.state.micOff || this.typing) return;
    // Nobody has spoken for a while: the microphone is let go of, not left open on the room.
    if (!this.spoke && this.replyDone && now - this.idleAt > IDLE_OFF_MS) {
      this.chime("mic-off");
      this.closeMic();
      this.set({ micOff: true, you: "", now: "", settled: 0 });
      this.meterTo(0);
      return;
    }
    // The room's own hum: followed down at once and up slowly, so a fan, or a microphone
    // that turns itself up in the quiet, doesn't pass for a voice that never stops.
    if (level < this.floor) this.floor = this.floor * 0.5 + level * 0.5;
    else if (level < this.floor * 4) this.floor += (level - this.floor) * 0.004;
    this.peak = Math.max(this.peak, level);
    const sound = level > Math.max(0.01, this.floor * 2.2);
    const told = this.heardBy.answering(now);
    // A turn begins with a voice, where the detector can say, and with loudness where it can't
    // yet. Once begun, the sound dropping is the pause, told at once; a quiet voice keeps it
    // going, and sound that is nobody's (a fan, music) doesn't.
    const loud = !this.spoke
      ? told
        ? this.heardBy.begun(now)
        : sound
      : // Its answers come late while words are heard: its last word on the sound stands a while.
        this.heardBy.answering(now, 3000)
        ? (sound && this.heardBy.voiceless(this.spokeAt) < VOICELESS_MS) ||
          this.heardBy.voiceWithin(now, 200)
        : sound;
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
      if (
        !told &&
        !this.captioning &&
        now - this.lastCaption > 2000 &&
        this.peak > this.floor * 1.5
      ) {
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
    if (now - this.lastLoud > 250 && this.early?.at !== this.lastLoud) {
      const at = this.lastLoud;
      const turn = this.turn;
      const heard = this.hear(true);
      this.early = { at, heard };
      // The surer words, as soon as they are known: whether the line is whole is judged on them.
      void heard.then((text) => {
        if (turn !== this.turn || this.early?.at !== at || !text) return;
        if (words(text).join(" ") !== words(this.lastHeard).join(" "))
          this.sameSince = performance.now();
        this.lastHeard = text;
        this.set({ now: text, settled: text.length });
      });
    }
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
    // No captions once the sound has dropped: nothing new is being said, and they slow the turn's hearing.
    if (!this.captioning && now - this.lastLoud < 250 && now - this.lastCaption > CAPTION_MS) {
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
    this.timing.begin();
    this.timing.mark("quiet", this.lastLoud);
    this.timing.mark("ended", performance.now());
    this.set({ phase: "working" });
    const early = this.early;
    this.early = null;
    let line = early && early.at === this.lastLoud ? await early.heard : await this.hear(true);
    // "Thank you." out of a murmur: the other hearing is asked, and no words there is nothing said.
    if (madeUp(line) && !said(this.lastHeard).length && !said(await this.hear()).length) line = "";
    this.record();
    if (turn !== this.turn) return;
    // A cough or an "um" is not a message. "Yes" is: it may be the answer to what was just asked.
    if (!said(line).length || scrap(line)) {
      // The reply was stopped for what turned out to be nothing (a cough, an "mm"): its rest is said after all.
      const cut = this.cut;
      this.cut = null;
      if (cut && performance.now() - cut.at < RESUME_MS) {
        this.reply(cut.rest.join(" "), true);
        return;
      }
      this.set({ phase: "listening", now: "", settled: 0 });
      return;
    }
    this.cut = null;
    await this.act(line, turn);
  }

  /** A line typed into the bar: acted on as a spoken one is, and answered the same way. */
  async type(line: string): Promise<void> {
    const typed = line.trim();
    if (!this.state.on || !typed || this.state.phase !== "listening") return;
    const turn = ++this.turn;
    this.typing = false;
    this.timing.begin();
    this.timing.mark("ended", performance.now());
    this.set({ phase: "working" });
    this.record();
    await this.act(typed, turn);
  }

  /** Something is being typed: what the microphone hears meanwhile is not a turn. */
  setTyping(typing: boolean): void {
    if (typing === this.typing) return;
    this.typing = typing;
    if (!typing || this.state.phase !== "listening") return;
    this.record();
    this.set({ you: "", now: "", settled: 0 });
  }

  /**
   * Stop what was asked: the agent's turn ends, nothing more is said, and the bar listens
   * again. What it already changed on the map stays, and is undone as any change is.
   */
  cancel(): void {
    if (!this.state.on || this.state.phase === "listening") return;
    this.turn += 1;
    this.speakingTurn += 1;
    if (this.workingTimer) clearTimeout(this.workingTimer);
    try {
      this.aside?.stop();
    } catch {
      // Already ended.
    }
    this.aside = null;
    this.hush();
    this.queue = [];
    this.cut = null;
    // Not yet answered: its chat is stopped, now or as soon as it is known which it is.
    if (!this.replyDone) {
      if (this.thread)
        void anur.call("thread:stop", { thread: this.thread }).catch(() => undefined);
      else if (this.awaitingThread !== null) {
        this.stopFirst = true;
        this.stoppedLine = this.awaitingThread;
      }
    }
    this.replyDone = true;
    this.awaitingThread = null;
    this.mine = false;
    this.host.working([]);
    this.idleAt = performance.now();
    this.record();
    this.set({ phase: "listening", you: "", now: "", settled: 0, box: null });
  }

  private async act(line: string, turn: number): Promise<void> {
    this.timing.mark("heard", performance.now());
    this.idleAt = performance.now();
    // Said to the session itself: done here, at once, and never a question for an agent.
    const local = localCommand(line);
    if (local === "repeat") {
      this.set({ you: line, now: "", settled: 0 });
      this.reply(this.lastSaid || "I haven't said anything yet.", true);
      return;
    }
    if (local === "quiet") {
      this.set({ phase: "listening", you: "", now: "", settled: 0, box: null });
      return;
    }
    if (local === "mic-off") {
      this.chime("mic-off");
      this.closeMic();
      this.set({ phase: "listening", micOff: true, you: "", now: "", settled: 0 });
      this.meterTo(0);
      return;
    }
    if (local === "end") {
      this.stop();
      return;
    }
    this.chime("heard");
    this.idleAt = performance.now();
    this.set({ you: line, now: "", settled: 0, box: null });
    // Something new was asked for: the camera follows again, though the map was moved by hand.
    camera().resume();
    // Heard, and something is being done: said once if the answer isn't there in a moment.
    // Not the words said last time: the same ones after every question wear.
    this.filler = nextFiller(this.lastFiller);
    this.workingTimer = setTimeout(() => {
      if (turn === this.turn && this.state.phase === "working") {
        if (!this.state.now) this.set({ now: fillerShown(this.filler) });
        if (!this.state.muted) this.sayFiller();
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
        if (chat && !this.thread && this.state.on) this.chatIs(chat);
      });
      this.reply(said, true);
      return;
    }
    const asked = this.host.ask(line, this.thread);
    this.timing.mark("asked", performance.now());
    if (!asked) {
      this.reply("There's no map open to ask about.", true);
      return;
    }
    this.saidAhead = false;
    this.awaitingThread = line;
    this.mine = false;
    this.replyText = this.replyRest = "";
    this.replyDone = false;
    this.set({ box: asked.box, now: fillerShown(this.filler) });
  }

  /** The agent's side of the session's chat: its steps, its words as they are written, its end. */
  private threadEvent(e: EventPayload<"thread:event">): void {
    if (!this.state.on) return;
    if (e.kind === "thread") {
      // The chat this session's question started is the one its later questions go to.
      if (this.awaitingThread !== null && !this.thread) {
        const asked = e.thread.items.findLast((i) => i.kind === "message" && i.role === "person");
        if (asked?.kind === "message" && asked.text.trim() === this.awaitingThread.trim())
          this.chatIs(e.thread.id);
      }
      // Stopped before its chat was known: known now. Later lines go to the same chat.
      if (this.stopFirst && !this.thread) {
        const mine = e.thread.items.findLast((i) => i.kind === "message" && i.role === "person");
        if (mine?.kind === "message" && mine.text.trim() === this.stoppedLine.trim()) {
          this.stopFirst = false;
          this.chatIs(e.thread.id);
          void anur.call("thread:stop", { thread: e.thread.id }).catch(() => undefined);
        }
      }
      if (e.thread.id !== this.thread || this.replyDone) return;
      // Its line is in the chat: what is written from here is the answer to it.
      if (!this.mine && this.awaitingThread !== null) {
        const asked = e.thread.items.findLast((i) => i.kind === "message" && i.role === "person");
        this.mine = asked?.kind === "message" && asked.text.trim() === this.awaitingThread.trim();
      }
      if (e.thread.busy || !this.mine) return;
      // The turn is over: what wasn't said as it was written is said now.
      const last = e.thread.items.findLast((i) => i.kind === "message" && i.role === "agent");
      const all = last?.kind === "message" ? last.text : "";
      const left = this.replyText ? this.replyRest : all;
      this.replyRest = "";
      this.replyDone = true;
      this.awaitingThread = null;
      // What it was doing was said before the step: its closing "Done." adds nothing to hear.
      this.sayMore(this.saidAhead && closing(left) ? "" : left, true);
      return;
    }
    // An earlier turn still running in this chat isn't this session's to say.
    if (e.thread !== this.thread || this.replyDone || !this.mine) return;
    if (e.kind === "tool") {
      this.timing.mark("tool", performance.now());
      // Words written before a step are whole: said now, not when the step is over.
      const before = spokenText(this.replyRest).trim();
      if (before) {
        this.replyRest = "";
        this.saidAhead = true;
        this.sayMore(before, false);
        return;
      }
    }
    if (e.kind === "text") this.timing.mark("text", performance.now());
    if (e.kind === "tool" && this.state.phase === "working") {
      this.set({ now: workingWord(e.title) });
      return;
    }
    if (e.kind === "text") {
      this.replyRest += e.text;
      // After words said ahead of a step, a closing "Done." is not a sentence to say.
      if (this.saidAhead && closing(this.replyRest)) return;
      const { whole, rest } = sentencesIn(spokenText(this.replyRest));
      if (!whole.length) {
        // Nothing of the reply said yet: its first clause goes now, not when its sentence ends.
        const early = this.replyText || this.queue.length ? null : firstClause(rest);
        if (!early) return;
        this.replyRest = early.rest;
        this.sayMore(early.clause, false);
        return;
      }
      this.replyRest = rest;
      this.sayMore(whole.join(" "), false);
    }
  }

  /**
   * The fillers' sounds, made one after another as the session starts, so saying one doesn't
   * wait on the voice: made on the spot it came a second after its words showed in the bar.
   */
  private async makeFillers(): Promise<void> {
    const ctx = this.ctx;
    this.fillerSounds = FILLERS.map(() => null);
    for (const [i, text] of FILLERS.entries()) {
      if (!ctx || this.ctx !== ctx) return;
      const { wav } = await anur
        .call("voice:speak", { text, voice: loadVoice() })
        .catch(() => ({ wav: null }));
      if (!wav || this.ctx !== ctx) continue;
      const bytes = Uint8Array.from(atob(wav), (c) => c.charCodeAt(0));
      let sound = await ctx.decodeAudioData(bytes.buffer).catch(() => null);
      const speed = fillerSpeed(i);
      if (sound && speed !== 1) {
        const quick = faster(sound.getChannelData(0), speed, sound.sampleRate);
        sound = ctx.createBuffer(1, quick.length, sound.sampleRate);
        sound.getChannelData(0).set(quick);
      }
      this.fillerSounds[i] = sound;
    }
  }

  /** This turn's filler, said at once; nothing when its sound isn't made yet. */
  private sayFiller(): void {
    const ctx = this.ctx;
    const sound = this.fillerSounds[this.filler];
    if (!ctx || !sound) return;
    this.lastFiller = this.filler;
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
      this.replyText += `${this.replyText ? " " : ""}${clean}`;
      const cut = sentencesIn(`${clean} `);
      // All of it is said, a sentence at a time: the person talks over it to stop it.
      const more = [...cut.whole, ...(cut.rest.trim() ? [cut.rest.trim()] : [])];
      this.queue.push(...more);
      if (more.length) this.timing.mark("sentence", performance.now());
      if (this.playing && more[0] && this.queue[0] === more[0]) void this.soundFor(more[0]);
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
    // A filler isn't said over the answer.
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

  /** A sentence's sound, made once: asked for ahead of its turn, it is ready when that comes. */
  private soundFor(text: string): Promise<AudioBuffer | null> {
    const made = this.sounds.get(text);
    if (made) return made;
    const ctx = this.ctx;
    const from = performance.now();
    const making = anur
      .call("voice:speak", { text: text.slice(0, 600), voice: loadVoice() })
      .then(({ wav }) => {
        console.info(
          `[voice] sound for ${String(text.length)} letters made in ${((performance.now() - from) / 1000).toFixed(1)}s`,
        );
        if (!wav || !ctx) return null;
        return ctx.decodeAudioData(Uint8Array.from(atob(wav), (c) => c.charCodeAt(0)).buffer);
      })
      .catch(() => null);
    this.sounds.set(text, making);
    return making;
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
    const sound = await this.soundFor(text);
    this.sounds.delete(text);
    if (!sound || !this.state.on || (ofReply && turn !== this.speakingTurn)) return;
    if (!ofReply && (turn !== this.turn || this.state.phase !== "working")) return;
    // The next sentence's sound is made while this one is said, so there is no gap between them.
    const next = ofReply ? this.queue[0] : undefined;
    if (next) void this.soundFor(next);
    await new Promise<void>((resolve) => {
      const node = ctx.createBufferSource();
      node.buffer = sound;
      node.connect(this.out ?? ctx.destination);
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
      if (ofReply && !this.timing.has("sound")) {
        this.timing.mark("sound", performance.now());
        console.info(this.timing.line());
        const numbers = this.timing.numbers();
        if (numbers) track("perf.voice_turn", numbers);
        this.replies += 1;
      }
    });
  }

  private speakTick(level: number, now: number): void {
    if (this.state.muted || !this.playing || this.checking) return;
    // Loudness can't tell the person from the reply coming back through the speakers (it was tried:
    // with real speakers nothing short of shouting got through). So when the microphone has sound in
    // it, what it holds is heard, by the surer model, and it is their words that interrupt: two of
    // their own, not the reply's and not "okay"; or "stop" or "wait" alone.
    // Sound, or a voice the detector heard under it: echo cancelling leaves little of either.
    if (level > Math.max(0.01, this.floor * 2.2) || this.heardBy.voiceWithin(now, 300)) {
      if (now - this.overAt > 700) this.overFrom = now;
      this.overAt = now;
    }
    // Sound at the microphone while Anur talks: its voice is turned down at once, as a person's
    // drops when someone starts to speak, and comes back up if it was nothing. Quieter, less
    // of it leaks back into the microphone, so the person's words are heard more surely.
    this.duck(now - this.overAt < 700);
    if (now - this.overAt > 700 || now - this.lastOverCheck < OVER_MS) return;
    this.lastOverCheck = now;
    this.checking = true;
    const turn = this.speakingTurn;
    // The last few seconds, not the whole reply so far: the check stays as quick at the end of
    // a long answer as at its start.
    void this.hear(true, OVER_TAIL_S).then((heard) => {
      this.checking = false;
      if (turn !== this.speakingTurn || this.state.phase !== "speaking") return;
      // A word of their own, though not enough to stop it: they may be starting as it ends.
      if (ownWords(heard, this.replyText).length) this.ownAt = performance.now();
      if (!interrupts(heard, this.replyText)) return;
      // They are talking: it stops, and what they have said so far opens their turn. Only this
      // stretch of it: an "okay" said earlier that stopped nothing isn't part of what they say now.
      this.keepFrom = this.wordsFrom(now);
      this.speakingTurn += 1;
      this.hush();
      this.cut = this.queue.length ? { rest: [...this.queue], at: performance.now() } : null;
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

  /** Where the person's words over a reply start: when the sound began, within the last seconds heard. */
  private wordsFrom(now: number): number {
    return Math.max(this.overFrom - 300, now - OVER_TAIL_S * 1000);
  }

  /** Anur's voice down while the person may be talking, and back up after. */
  private duck(down: boolean): void {
    const out = this.out;
    if (!out || !this.ctx) return;
    const to = down ? DUCKED : 1;
    if (Math.abs(out.gain.value - to) < 0.01) return;
    out.gain.setTargetAtTime(to, this.ctx.currentTime, 0.04);
  }

  /** A short soft sound for what can't be seen without looking: heard, microphone off, microphone on. */
  private chime(kind: "heard" | "mic-off" | "mic-on"): void {
    const ctx = this.ctx;
    if (!ctx || this.state.muted) return;
    const notes = kind === "heard" ? [660] : kind === "mic-on" ? [520, 780] : [780, 520];
    notes.forEach((hz, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const at = ctx.currentTime + i * 0.09;
      osc.type = "sine";
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(CHIME, at + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.11);
      osc.connect(gain).connect(ctx.destination);
      osc.start(at);
      osc.stop(at + 0.13);
    });
  }

  private hush(): void {
    this.duck(false);
    this.sounds.clear();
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
      this.keepFrom = this.wordsFrom(performance.now());
      this.spoke = true;
      this.spokeAt = this.lastLoud = this.sameSince = performance.now();
    } else this.record();
    this.idleAt = performance.now();
    const said = this.replyText;
    if (said) this.lastSaid = said;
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
