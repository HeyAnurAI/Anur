import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { anur } from "../bridge.ts";
import { camera } from "../layout/map-camera.ts";
import { AgentMark } from "./AgentMark.tsx";
import {
  openVoiceSettings,
  useVoiceOffer,
  voiceBarHere,
  type VoiceChat,
} from "../layout/voice-offer.ts";
import { voicePicksNow } from "../layout/voice-picks.ts";
import { VoiceSession, type VoiceHost } from "../layout/voice-session.ts";
import { loadVoiceStyle } from "./voice-pref.ts";

/**
 * Voice mode on the map or the page (docs/patterns.md, Voice). On the map one
 * button at the bottom right starts it, and so does the message box's on either;
 * while it is on, a bar at the foot says which of three things is happening: it
 * hears you (your words as you say them), it is working (on which box), or it is
 * speaking (the reply, word by word). The speaker button is whether it talks back;
 * the cross ends voice mode. With nothing heard the bar is a line to type on, and
 * while Anur works or speaks it has a stop.
 */
/** The four waves' sizes, from the middle out. */
const WAVES = [0.5, 1, 0.75, 0.4];
const waveHeight = (level: number, k: number) => `${String(Math.round(4 + level * 14 * k))}px`;

export function VoiceBar({
  host,
  where = "map",
  cantHear,
  slot = null,
}: {
  host: VoiceHost;
  /** The page has no button of its own: the message box's starts it there. */
  where?: "map" | "page";
  /** Says the microphone couldn't be opened; left out, the map's note says it. */
  cantHear?: (says: string) => void;
  /** The map's toolbar spot for the button; none yet, no button. */
  slot?: HTMLElement | null;
}) {
  const hostNow = useRef(host);
  hostNow.current = host;
  const session = useMemo(
    () =>
      new VoiceSession({
        ask: (line, thread) => hostNow.current.ask(line, thread),
        working: (boxes) => {
          hostNow.current.working(boxes);
        },
        note: (thread, said, did) => hostNow.current.note(thread, said, did),
      }),
    [],
  );
  const v = useSyncExternalStore(session.subscribe, () => session.get());
  const { ready } = useVoiceOffer();
  const [draft, setDraft] = useState("");
  const cantHearNow = useRef(cantHear);
  cantHearNow.current = cantHear;
  // The mic's level moves the waves straight on the page, never through React: it changes many
  // times a second, and redrawing the bar for each made React give up on the map (#185, 2026-12-10).
  const waves = useRef<HTMLSpanElement>(null);
  const speaking = v.phase === "speaking";
  useEffect(() => {
    if (speaking) return;
    return session.onLevel((level) => {
      const bars = waves.current?.children;
      if (!bars) return;
      WAVES.forEach((k, i) => {
        const bar = bars[i] as HTMLElement | undefined;
        if (bar) bar.style.height = waveHeight(level, k);
      });
    });
  }, [session, speaking, v.on, v.phase]);
  // More words than the bar holds: it shows the latest heard, and the line being said.
  const nowEl = useRef<HTMLDivElement>(null);
  const saidEl = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = nowEl.current;
    if (!el) return;
    const said = v.phase === "speaking" ? saidEl.current : null;
    el.scrollTop = said ? Math.max(0, said.offsetTop - el.offsetTop - 21) : el.scrollHeight;
  }, [v.now, v.settled, v.phase, v.box]);

  // The session ends with its bar: when the map or the page it is on goes.
  useEffect(
    () => () => {
      session.stop();
    },
    [session],
  );
  // The message box's voice button starts it here, or ends it (layout/voice-offer.ts).
  useEffect(() => {
    const gone = voiceBarHere();
    // Voice always answers on its own agent now, so the bar has nobody else to name: a chat
    // gone on in is switched to voice's agent as the session starts (`voice:warm`). The naming
    // itself is kept (`who`, `otherThanVoice` in voice-picks.ts) for when that changes again.
    const start = (chat: VoiceChat | null) => {
      void session.start(chat?.thread ?? null).catch(() => {
        const says = "Anur can't hear: allow the microphone for it in System Settings.";
        if (cantHearNow.current) cantHearNow.current(says);
        else
          window.dispatchEvent(
            new CustomEvent("anur:action-said", { detail: { says, ok: false } }),
          );
      });
    };
    // From a chat open in the side panel it goes on in that chat; from the map's own button, a new one.
    const toggle = (e: Event) => {
      if (session.get().on) session.stop();
      else start((e as CustomEvent<VoiceChat | null>).detail);
    };
    window.addEventListener("anur:voice-toggle", toggle);
    return () => {
      gone();
      window.removeEventListener("anur:voice-toggle", toggle);
    };
  }, [session]);

  // Switched off or still downloading, the button is faint and opens Settings → Voice, as the
  // message box's does (Harshit, 2026-12-15); with nowhere to hear from, there's none.
  if (ready === "absent" && !v.on) return null;
  if (!v.on)
    return where === "page" || !slot
      ? null
      : createPortal(
          <button
            type="button"
            className={`map-tool${ready === "ready" ? "" : " off"}`}
            aria-label={ready === "ready" ? "Talk to the map" : "Turn on voice mode"}
            title={
              ready === "ready"
                ? "Talk to the map"
                : ready === "getting"
                  ? "Voice mode is still downloading: see Settings"
                  : "Voice mode is off: turn it on in Settings"
            }
            onClick={() => {
              if (ready !== "ready") openVoiceSettings();
              else window.dispatchEvent(new CustomEvent("anur:voice-toggle"));
            }}
          >
            <Talk />
          </button>,
          slot,
        );

  const settled = Math.max(0, Math.min(v.now.length, v.settled));
  return (
    <div
      className="voice-bar"
      data-where={where}
      data-phase={v.phase}
      data-mic={v.micOff ? "off" : "on"}
      data-own-keys=""
      role="status"
      aria-live="off"
    >
      <div className="voice-orb" aria-hidden="true">
        {v.phase === "working" ? (
          <span className="voice-spin" />
        ) : (
          <span className="voice-waves" ref={waves}>
            {WAVES.map((k, i) => (
              <i key={i} style={speaking ? { height: waveHeight(10 / 14, k) } : undefined} />
            ))}
          </span>
        )}
      </div>
      {v.phase === "listening" && (draft || !v.now) ? (
        // Nothing heard and nothing said: the bar is a line to type on, sent as a spoken one is.
        <input
          className="voice-type"
          value={draft}
          placeholder={v.micOff ? "Microphone off: type here" : "Listening… or type"}
          aria-label="Type to Anur"
          onChange={(e) => {
            setDraft(e.target.value);
            session.setTyping(e.target.value.trim() !== "");
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") {
              setDraft("");
              session.setTyping(false);
              e.currentTarget.blur();
            } else if (e.key === "Enter" && !e.nativeEvent.isComposing && draft.trim()) {
              const line = draft;
              setDraft("");
              void session.type(line);
            }
          }}
        />
      ) : (
        <div className="voice-words">
          {v.you ? <div className="voice-you">{`You: ${v.you}`}</div> : null}
          <div className="voice-now" ref={nowEl}>
            {v.phase === "working" && v.box ? (
              <>
                {v.now || "Checking"} <span className="voice-box">{v.box}</span>
              </>
            ) : v.now ? (
              <>
                {v.now.slice(0, settled)}
                <span className="voice-faint" ref={saidEl}>
                  {v.now.slice(settled)}
                </span>
              </>
            ) : (
              <span className="voice-faint">
                {v.phase !== "listening" ? "" : v.micOff ? "Microphone off" : "Listening…"}
              </span>
            )}
          </div>
        </div>
      )}
      {/* Who answers, when it isn't voice's own agent: why an answer may take longer than voice's do. */}
      {v.who ? (
        <span className="voice-who" title={`${v.who.label} answers in this chat`}>
          <AgentMark agent={v.who.agent} />
          <span className="truncate">{v.who.label}</span>
        </span>
      ) : null}
      {v.phase !== "listening" ? (
        <button
          type="button"
          className="voice-btn voice-stop"
          aria-label="Stop"
          title="Stop"
          onClick={() => {
            session.cancel();
          }}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path
              d="M5.5 3.5v9M10.5 3.5v9"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        </button>
      ) : null}
      <button
        type="button"
        className="voice-btn"
        aria-pressed={v.micOff}
        aria-label={v.micOff ? "Turn the microphone on" : "Turn the microphone off"}
        title={v.micOff ? "The microphone is off: press to talk" : "Turn the microphone off"}
        onClick={() => {
          void session.toggleMic().catch(() => undefined);
        }}
      >
        <svg width="18" height="18" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <rect
            x="5.75"
            y="1.75"
            width="4.5"
            height="7.5"
            rx="2.25"
            stroke="currentColor"
            strokeWidth="1.3"
          />
          <path
            d="M3.5 7.5a4.5 4.5 0 0 0 9 0M8 12v2.25"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinecap="round"
          />
          {v.micOff ? (
            <path
              d="M2.5 2.5l11 11"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinecap="round"
            />
          ) : null}
        </svg>
      </button>
      <button
        type="button"
        className="voice-btn"
        aria-pressed={v.muted}
        aria-label={v.muted ? "Let Anur speak" : "Mute Anur's voice"}
        title={v.muted ? "Anur is muted: press to let it speak" : "Mute Anur's voice"}
        onClick={() => {
          session.toggleMute();
        }}
      >
        <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true">
          <path
            d="M2.5 6v4h2.5l3.5 3V3L5 6z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          {v.muted ? (
            <path
              d="M11 6l3.5 4M14.5 6L11 10"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinecap="round"
            />
          ) : (
            <path
              d="M11 5.5a3.5 3.5 0 0 1 0 5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinecap="round"
            />
          )}
        </svg>
      </button>
      <button
        type="button"
        className="voice-btn"
        aria-label="End voice mode"
        title="End voice mode"
        onClick={() => {
          session.stop();
        }}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path
            d="M4 4l8 8M12 4l-8 8"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </div>
  );
}

/** Voice mode's mark, as on the message box's button: the microphone alone is dictation's. */
const Talk = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <path
      d="M2 7.2v1.6M5 5v6M8 2.5v11M11 5v6M14 7.2v1.6"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
  </svg>
);

/**
 * Voice mode on the page: one chat on the doc itself, as on the map, shown in the
 * panel beside the page as it goes. There are no boxes here to ring: a box worked on is
 * its section, which the page scrolls to.
 */
export function PageVoice({
  docPath,
  docText,
  first,
  cantHear,
}: {
  docPath: string;
  docText: () => string;
  /** The doc's own section, which the session's chat is on. */
  first: { index: number; path: string[] } | null;
  cantHear: (says: string) => void;
}) {
  return (
    <VoiceBar
      where="page"
      cantHear={cantHear}
      host={{
        ask: (line, thread) => {
          if (!first) return null;
          // Who answers, with which model and thinking level: Settings → Voice.
          const picks = voicePicksNow();
          const style = loadVoiceStyle();
          if (thread)
            void anur.call("thread:send", {
              thread,
              path: docPath,
              text: docText(),
              message: line,
              voice: true,
              page: true,
              ...(picks ? { agent: picks.agent, options: picks.options } : {}),
              ...(style ? { style } : {}),
            });
          // The panel starts it, so the chat opens there and its words are seen as they come.
          else
            window.dispatchEvent(
              new CustomEvent("anur:map-ask", {
                detail: {
                  index: first.index,
                  path: first.path,
                  question: line,
                  voice: true,
                  ...(picks ? { picks: { agent: picks.agent, options: picks.options } } : {}),
                },
              }),
            );
          return { box: "" };
        },
        // No boxes to ring here: the page goes to the section of the box worked on (the camera's page side).
        working: (ids) => {
          if (ids.length) camera().focus(ids);
        },
        note: async (thread, said, did) =>
          (
            await anur
              .call("thread:note", { thread, path: docPath, text: docText(), said, did })
              .catch(() => ({ thread }))
          ).thread,
      }}
    />
  );
}
