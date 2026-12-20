import { useEffect, useRef, useState } from "react";
import { PHONON_VOICES as VOICES, type PhononVoice as VoiceChoice } from "@heyanurai/voice";
import { anur } from "../bridge.ts";
import { Switch } from "./Switch.tsx";
import { loadVoice, loadVoiceStyle, saveVoice, saveVoiceStyle } from "./voice-pref.ts";
import { VOICE_STYLE, VOICE_STYLE_MAX } from "../../../shared/voice-ask.ts";
import {
  type Choice,
  type VoicePicks,
  loadVoiceSaved,
  readVoicePicks,
  saveVoiceSaved,
} from "../layout/voice-picks.ts";

type Now = { speak: Ready; hear: Ready; turn: Ready; on: boolean; progress: number | null };
type Ready = "ready" | "getting" | "none";

/** Voice mode changed here: the map's voice button looks again. */
const changed = () => window.dispatchEvent(new CustomEvent("anur:voice-changed"));

/**
 * Settings → Voice. The switch fetches voice mode's files or removes them; the
 * voice is picked once they are here. Picking one plays it; it becomes the
 * choice once it has spoken, so a voice that couldn't be fetched is never kept.
 */
export function VoicePicker() {
  const [picked, setPicked] = useState(() => loadVoice());
  const [now, setNow] = useState<Now | null>(null);
  /** The switch was just flipped: off is removing files, which takes a moment. */
  const [busy, setBusy] = useState(false);
  /** The voice being fetched or made, and the one being heard. */
  const [getting, setGetting] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  /** The voice just asked for: shown in the box at once, before it has spoken. */
  const [wanted, setWanted] = useState<string | null>(null);
  const made = useRef(new Map<string, string>());
  const audio = useRef<{ ctx: AudioContext; node: AudioBufferSourceNode | null } | null>(null);
  const asked = useRef(0);
  const all = now?.hear === "ready" && now.speak === "ready" && now.turn === "ready";
  const coming = now?.on === true && !all;

  // While its files come, looked at every second: the bar moves and the picker shows when done.
  useEffect(() => {
    let off = false;
    const look = () =>
      void anur
        .call("voice:status", {})
        .then((s) => {
          if (off) return;
          setNow(s);
        })
        .catch(() => undefined);
    look();
    const timer = coming ? setInterval(look, 1000) : undefined;
    return () => {
      off = true;
      clearInterval(timer);
    };
  }, [coming]);
  useEffect(() => {
    if (all) changed();
  }, [all]);
  useEffect(
    () => () => {
      audio.current?.node?.stop();
      void audio.current?.ctx.close();
    },
    [],
  );

  const flip = (on: boolean) => {
    stop();
    made.current.clear();
    setBusy(true);
    setNow((n) => (n ? { ...n, on } : n));
    void anur
      .call("voice:set", { on })
      .then(setNow)
      .catch(() => undefined)
      .finally(() => {
        setBusy(false);
        changed();
      });
  };

  const stop = () => {
    asked.current++;
    audio.current?.node?.stop();
    setPlaying(null);
    setGetting(null);
  };

  const hear = async (v: VoiceChoice) => {
    if (playing === v.name || getting === v.name) {
      stop();
      return;
    }
    stop();
    const mine = asked.current;
    setFailed(null);
    setWanted(v.name);
    let wav = made.current.get(v.name) ?? null;
    if (!wav) {
      // Said only when it takes a while: a voice new to this computer is a small download first.
      const slow = setTimeout(() => {
        if (mine === asked.current) setGetting(v.name);
      }, 700);
      wav = (
        await anur
          .call("voice:speak", { text: `Hi, I'm ${v.name}. This is how I sound.`, voice: v.name })
          .catch(() => ({ wav: null }))
      ).wav;
      clearTimeout(slow);
      if (wav) made.current.set(v.name, wav);
    }
    if (!wav) {
      if (mine === asked.current) {
        setGetting(null);
        setWanted(null);
        setFailed(v.name);
      }
      return;
    }
    // It spoke, so its file is here: now it can be the choice.
    saveVoice(v.name);
    void anur.call("voice:picked", { voice: v.name });
    setPicked(v.name);
    setWanted((w) => (w === v.name ? null : w));
    if (mine !== asked.current) return;
    setGetting(null);
    audio.current ??= { ctx: new AudioContext(), node: null };
    const { ctx } = audio.current;
    const bytes = Uint8Array.from(atob(wav), (c) => c.charCodeAt(0));
    const sound = await ctx.decodeAudioData(bytes.buffer).catch(() => null);
    if (!sound || mine !== asked.current) return;
    const node = ctx.createBufferSource();
    node.buffer = sound;
    node.connect(ctx.destination);
    node.onended = () => {
      if (mine === asked.current) setPlaying(null);
    };
    audio.current.node = node;
    setPlaying(v.name);
    node.start();
  };

  if (!now) return null;
  const pct = Math.round((now.progress ?? 0) * 100);
  const voice = VOICES.find((v) => v.name === picked) ?? VOICES[0];
  return (
    <>
      <div className="settings-row">
        <div className="settings-row-text">
          <div className="settings-row-title">Voice mode</div>
          <div className="settings-row-detail">
            {coming
              ? `Downloading… ${String(pct)}%`
              : busy && !now.on
                ? "Removing voice mode from this computer…"
                : "Talk to the map and hear it answer. Turning it on downloads its files; turning it off removes them, unless another Anur app on this computer still uses them."}
          </div>
          {coming ? (
            <div
              className="voice-progress"
              role="progressbar"
              aria-label="Voice mode download"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
            >
              <span style={{ width: `${String(pct)}%` }} />
            </div>
          ) : null}
        </div>
        <Switch on={now.on} label="Voice mode" disabled={busy} onChange={flip} />
      </div>
      {all && now.on ? (
        <div className="settings-row">
          <div className="settings-row-text">
            <div className="settings-row-title">Voice</div>
            <div className="settings-row-detail">
              {getting
                ? `Downloading ${getting}…`
                : failed
                  ? `Couldn't get ${failed}. Check your connection.`
                  : "The voice Anur answers in."}
            </div>
          </div>
          <select
            className="settings-select"
            aria-label="Voice"
            value={wanted ?? picked}
            onChange={(e) => {
              const v = VOICES.find((x) => x.name === e.target.value);
              if (v) void hear(v);
            }}
          >
            {(["American", "British"] as const).map((accent) => (
              <optgroup key={accent} label={accent}>
                {VOICES.filter((v) => v.accent === accent).map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name} · {v.sounds}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <button
            type="button"
            className="settings-button voice-play"
            aria-label={playing ? "Stop" : "Play this voice"}
            title={playing ? "Stop" : "Play"}
            onClick={() => {
              if (playing) stop();
              else if (voice) void hear(voice);
            }}
          >
            {playing ? (
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                <rect x="2" y="2" width="8" height="8" rx="1.5" fill="currentColor" />
              </svg>
            ) : (
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                <path
                  d="M3 1.6v8.8a.5.5 0 0 0 .76.43l7.1-4.4a.5.5 0 0 0 0-.86l-7.1-4.4A.5.5 0 0 0 3 1.6z"
                  fill="currentColor"
                />
              </svg>
            )}
          </button>
        </div>
      ) : null}
      {all && now.on ? <AnswersWith /> : null}
      {all && now.on ? <AnswersStyle /> : null}
    </>
  );
}

/** Who answers in voice mode: the agent, its model and its thinking level, the recommended one of each marked. */
function AnswersWith() {
  const [picks, setPicks] = useState<VoicePicks | null>(null);
  useEffect(() => {
    let off = false;
    const read = () =>
      void readVoicePicks().then((p) => {
        if (!off) setPicks(p);
      });
    read();
    // An agent lists its models a moment after it is first asked.
    const offOptions = anur.on("agent:options", read);
    const offAgents = anur.on("agents:changed", read);
    return () => {
      off = true;
      offOptions();
      offAgents();
    };
  }, []);
  if (!picks) return null;
  const keep = (change: { agent?: VoicePicks["agent"]; model?: string; effort?: string }) => {
    const saved = loadVoiceSaved();
    const agent = change.agent ?? picks.agent;
    const mine = { ...saved.picks[agent] };
    if (change.model !== undefined) {
      mine.model = change.model;
      // Another model has its own thinking levels: the recommended one of those, until picked.
      delete mine.effort;
    }
    if (change.effort !== undefined) mine.effort = change.effort;
    saveVoiceSaved({ agent, picks: { ...saved.picks, [agent]: mine } });
    void readVoicePicks().then(setPicks);
  };
  const label = (c: { name: string; recommended: boolean }) =>
    c.recommended ? `${c.name} (Recommended)` : c.name;
  const pick = (
    title: string,
    detail: string,
    value: string,
    choices: Choice[],
    onPick: (value: string) => void,
  ) => (
    <div className="settings-row">
      <div className="settings-row-text">
        <div className="settings-row-title">{title}</div>
        <div className="settings-row-detail">{detail}</div>
      </div>
      <select
        className="settings-select"
        aria-label={title}
        value={value}
        onChange={(e) => {
          onPick(e.target.value);
        }}
      >
        {choices.map((c) => (
          <option key={c.value} value={c.value}>
            {label(c)}
          </option>
        ))}
      </select>
    </div>
  );
  return (
    <>
      {pick(
        "Agent",
        "The agent that answers when you talk to the map.",
        picks.agent,
        picks.agents.map((a) => ({ value: a.id, name: a.name, recommended: a.recommended })),
        (agent) => {
          keep({ agent: agent as VoicePicks["agent"] });
        },
      )}
      {picks.model
        ? pick(
            "Model",
            "A quicker model answers sooner.",
            picks.model.value,
            picks.model.choices,
            (model) => {
              keep({ model });
            },
          )
        : null}
      {picks.effort
        ? pick(
            "Thinking",
            "Less thinking answers sooner.",
            picks.effort.value,
            picks.effort.choices,
            (effort) => {
              keep({ effort });
            },
          )
        : null}
    </>
  );
}

/** How spoken answers sound: the default until the person writes their own; what voice relies on stays fixed. */
function AnswersStyle() {
  const [text, setText] = useState(() => loadVoiceStyle() || VOICE_STYLE);
  const mine = text.trim() !== VOICE_STYLE;
  return (
    <div className="settings-row settings-row-stacked">
      <div className="settings-row-head">
        <div className="settings-row-title">How it answers</div>
        {mine ? (
          <button
            type="button"
            className="settings-link"
            onClick={() => {
              setText(VOICE_STYLE);
              saveVoiceStyle("");
            }}
          >
            Reset to default
          </button>
        ) : null}
      </div>
      <textarea
        className="settings-textarea"
        aria-label="How it answers"
        rows={4}
        maxLength={VOICE_STYLE_MAX}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          saveVoiceStyle(e.target.value);
        }}
        // An emptied box is the default again, shown as soon as it's left.
        onBlur={() => {
          if (!text.trim()) setText(VOICE_STYLE);
        }}
      />
    </div>
  );
}
