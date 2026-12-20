/**
 * Voice mode on the map: @heyanurai/voice's conversation, given Anur's hearing and speaking
 * (main/index.ts, through the bridge), its chats as the agent, and the map for the rest:
 * actions that run at once, box names put right, the camera, the box being worked on.
 */
import {
  Conversation,
  namesFixed,
  remoteEngine,
  ReplyFeed,
  type ConversationEvent,
  type ConversationState,
  type EngineCall,
  type ReplyEvent,
} from "@heyanurai/voice";
import tapUrl from "@heyanurai/voice/tap.worklet.js?url&no-inline";
import { setVoiceChat } from "./voice-chat.ts";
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

export type VoicePhase = ConversationState["phase"];

/** The conversation's state as the bar reads it. */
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

const defined = (o: Record<string, number | undefined>) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Record<
    string,
    number
  >;

/** The conversation's events that are usage events, named as PostHog has them. */
function measured(e: ConversationEvent) {
  if (e.kind === "started") track("voice.started", {});
  else if (e.kind === "ended") track("voice.ended", { ms: e.ms, turns: e.turns });
  else if (e.kind === "hearing") track("perf.hear", { ms: e.ms, audio_ms: e.audioMs });
  else if (e.kind === "turn")
    track("perf.voice_turn", {
      ms: e.ms,
      asked: e.asked,
      ...defined({
        pause_ms: e.pauseMs,
        hear_ms: e.hearMs,
        to_agent_ms: e.toAgentMs,
        agent_ms: e.agentMs,
        first_words_ms: e.firstWordsMs,
        voice_ms: e.voiceMs,
      }),
    });
}

const MUTED = "anur.voice.muted";

/** The engine's calls, as main answers them (`voice:*`). */
const call: EngineCall = (name, args) => anur.call(`voice:${name}` as never, args as never);
const engine = remoteEngine(call);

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
let answering = false;
/** Voice mode is working on a request or saying its answer: the bar is where that is told. */
export const voiceAnswering = () => answering;

/** The line the session's chat was last asked, read from the chat: its person's last message. */
const lastAsked = (items: readonly { kind: string; role?: string; text?: string }[]) => {
  const asked = items.findLast((i) => i.kind === "message" && i.role === "person");
  return asked?.text?.trim() ?? null;
};

export class VoiceSession {
  private readonly conv: Conversation;
  private readonly tells = new Set<() => void>();
  /** The session's chat: what its lines are asked in. */
  private thread: string | null = null;
  /**
   * The line being answered, and its reply. `mine` once its line is the chat's last: a chat
   * gone on in may still be answering something earlier, and that is not this session's to say.
   */
  private asking: { line: string; mine: boolean; feed: ReplyFeed } | null = null;
  /** The session's first question was stopped before its chat was known: stopped when it is. */
  private stopFirst = false;
  private stoppedLine = "";
  private who: VoiceState["who"] = null;
  private offs: (() => void)[] = [];
  private shown: { from: ConversationState; who: VoiceState["who"]; state: VoiceState } | null =
    null;

  constructor(private readonly host: VoiceHost) {
    this.conv = new Conversation({
      engine: {
        ...engine,
        // The voice picked in Settings → Voice, as it is now: a change is heard at the next sentence.
        speak: (text) => engine.speak(text, { voice: loadVoice() }),
      },
      agent: (line, { signal }) => this.ask(line, signal),
      shortcut: (line) => this.quick(line),
      // A box's name misheard is put right from the map.
      correct: (heard) =>
        namesFixed(
          heard,
          seenNow().boxes.map((x) => x.name),
        ),
      onEvent: (e) => {
        // Something new was asked for: the camera follows again, though the map was moved by hand.
        if (e.kind === "heard" && !e.command) camera().resume();
        if (e.kind === "idle") host.working([]);
        measured(e);
      },
      name: "Anur",
      muted: localStorage.getItem(MUTED) === "1",
      tapUrl,
    });
    this.conv.subscribe(() => {
      const s = this.conv.get();
      answering = s.on && s.phase !== "listening";
      this.tell();
    });
  }

  private tell() {
    for (const t of this.tells) t();
  }

  get(): VoiceState {
    const from = this.conv.get();
    if (this.shown?.from !== from || this.shown.who !== this.who) {
      this.shown = {
        from,
        who: this.who,
        state: {
          on: from.on,
          phase: from.phase,
          you: from.heard,
          now: from.caption,
          settled: from.settled,
          box: from.about,
          muted: from.muted,
          micOff: !from.micOn,
          who: this.who,
        },
      };
    }
    return this.shown.state;
  }
  subscribe = (tell: () => void) => {
    this.tells.add(tell);
    return () => this.tells.delete(tell);
  };
  onLevel = (tell: (level: number) => void) => this.conv.onLevel(tell);

  /**
   * `thread`: the chat to go on in, when voice mode is started from one open in the side panel,
   * whose agent already has the conversation; it answers on voice's own agent from here.
   * Without one, the session's chat is made by its first line.
   */
  async start(thread: string | null = null): Promise<void> {
    if (this.conv.get().on) return;
    await this.conv.start();
    // A session is a chat of its own, unless it was started from one: what "it" meant last
    // time is rarely what is meant now.
    this.chatIs(thread);
    this.asking = null;
    this.stopFirst = false;
    const offThread = anur.on("thread:event", (e) => {
      this.threadEvent(e);
    });
    // An action the agent ran on the map: the bar names the box it acted on.
    const ran = (e: Event) => {
      const { names, ids } = (e as CustomEvent<{ names: string[]; ids: string[] }>).detail;
      if (this.conv.get().phase !== "working" || !names[0]) return;
      this.conv.setAbout(names.join(", "));
      this.host.working(ids);
    };
    const news = (e: Event) => {
      this.conv.announce((e as CustomEvent<string>).detail);
    };
    window.addEventListener("anur:action-ran", ran);
    window.addEventListener("anur:voice-news", news);
    this.offs = [
      offThread,
      () => {
        window.removeEventListener("anur:action-ran", ran);
      },
      () => {
        window.removeEventListener("anur:voice-news", news);
      },
    ];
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
  }

  stop(): void {
    if (this.conv.get().on) window.dispatchEvent(new CustomEvent("anur:voice-off"));
    // Its question still being answered is stopped with it (`ask`'s signal).
    this.conv.stop();
    for (const off of this.offs) off();
    this.offs = [];
    this.asking?.feed.end();
    this.asking = null;
    this.stopFirst = false;
    this.who = null;
    setVoiceChat(null);
    this.tell();
  }

  toggleMic = () => this.conv.setMic(!this.conv.get().micOn);
  type = (line: string) => this.conv.send(line);
  setTyping = (typing: boolean) => {
    this.conv.setTyping(typing);
  };
  cancel = () => {
    this.conv.cancel();
  };

  toggleMute(): void {
    const muted = !this.conv.get().muted;
    this.conv.setMuted(muted);
    localStorage.setItem(MUTED, muted ? "1" : "0");
  }

  /** Who answers in the chat this session goes on in, once that is worked out; null for voice's own. */
  setWho(who: VoiceState["who"]): void {
    if (!this.conv.get().on) return;
    this.who = who;
    this.tell();
  }

  /** The session's chat, known: said too to what follows that chat's work (voice-chat.ts). */
  private chatIs(thread: string | null): void {
    this.thread = thread;
    setVoiceChat(thread);
  }

  /**
   * Words Anur knows run at once. Anything else goes straight to the session's chat, whose agent
   * answers or runs the action itself (anur_run_action): one hop, not a reading and then an asking.
   */
  private async quick(line: string): Promise<string | null> {
    const did = await toldWhat(line, QUICK, appWide);
    if (!did.taken) return null;
    this.host.working(did.boxes);
    const said = aloud(did.says);
    // Kept in the session's chat, which is made now if this is its first line: the whole
    // conversation is there to read, and the agent has it when it is next asked.
    void this.host.note(this.thread, line, said).then((chat) => {
      if (chat && !this.thread && this.conv.get().on) this.chatIs(chat);
    });
    return said;
  }

  /** A line asked in the session's chat: its reply is what the chat's agent writes. */
  private ask(line: string, signal: AbortSignal): AsyncIterable<ReplyEvent> {
    this.asking?.feed.end();
    const feed = new ReplyFeed();
    const asked = this.host.ask(line, this.thread);
    if (!asked) {
      this.asking = null;
      feed.push({ kind: "done", text: "There's no map open to ask about." });
      feed.end();
      return feed;
    }
    this.conv.setAbout(asked.box);
    const asking = { line, mine: false, feed };
    this.asking = asking;
    // Stopped: its chat is stopped, now or as soon as it is known which it is.
    signal.addEventListener(
      "abort",
      () => {
        if (this.thread)
          void anur.call("thread:stop", { thread: this.thread }).catch(() => undefined);
        else {
          this.stopFirst = true;
          this.stoppedLine = line;
        }
        feed.end();
        if (this.asking === asking) this.asking = null;
      },
      { once: true },
    );
    return feed;
  }

  /** The agent's side of the session's chat: its steps, its words as they are written, its end. */
  private threadEvent(e: EventPayload<"thread:event">): void {
    if (!this.conv.get().on) return;
    const a = this.asking;
    if (e.kind === "thread") {
      const last = lastAsked(e.thread.items);
      // The chat this session's question started is the one its later questions go to.
      if (a && !this.thread && last === a.line.trim()) this.chatIs(e.thread.id);
      // Stopped before its chat was known: known now. Later lines go to the same chat.
      if (this.stopFirst && !this.thread && last === this.stoppedLine.trim()) {
        this.stopFirst = false;
        this.chatIs(e.thread.id);
        void anur.call("thread:stop", { thread: e.thread.id }).catch(() => undefined);
      }
      if (!a || e.thread.id !== this.thread) return;
      // Its line is in the chat: what is written from here is the answer to it.
      if (!a.mine) a.mine = last === a.line.trim();
      if (e.thread.busy || !a.mine) return;
      // The turn is over.
      const reply = e.thread.items.findLast((i) => i.kind === "message" && i.role === "agent");
      a.feed.push({ kind: "done", text: reply?.kind === "message" ? reply.text : "" });
      a.feed.end();
      this.asking = null;
      return;
    }
    // An earlier turn still running in this chat isn't this session's to say.
    if (!a || e.thread !== this.thread || !a.mine) return;
    if (e.kind === "tool") a.feed.push({ kind: "step", label: workingWord(e.title) });
    if (e.kind === "text") a.feed.push({ kind: "text", text: e.text });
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
