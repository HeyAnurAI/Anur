/**
 * Think's box for writing to the agent: text, attachments and the queue of messages waiting their turn.
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { AgentCommand } from "@anur/core";
import type { AgentId } from "../../../shared/agents.ts";
import {
  pickHolds,
  runsName,
  slashItems,
  type SlashAction,
  type SlashItem,
} from "../layout/slash-list.ts";
import { SlashList } from "./SlashList.tsx";
import { loadDraft, saveDraft } from "./think-memory.ts";
import { anur } from "../bridge.ts";
import { Icon, type Attachment, type Queued, FileCard } from "./think-parts.tsx";
import { PastChats } from "./PastChats.tsx";
import { Dictation } from "../layout/voice-dictate.ts";
import {
  cantHear,
  openVoiceSettings,
  toggleVoice,
  useVoiceOffer,
  type VoiceChat,
} from "../layout/voice-offer.ts";

export function Composer({
  placeholder,
  busy,
  disabled,
  onSend,
  slash,
  onStop,
  sendLabel,
  pickers,
  lock,
  attached = [],
  onAttach,
  pastChats = false,
  onAttachImage,
  onUnattach,
  inserted = null,
  chip = null,
  queue = [],
  onQueue,
  onUnqueue,
  onSendNow,
  draftKey,
  voiceChat = null,
  noVoice = false,
}: {
  /** The chat this box replies in: voice mode started here goes on in it. None starts its own chat. */
  voiceChat?: VoiceChat | null;
  /** No voice mode from this box: its chat isn't about the map or page beside it. */
  noVoice?: boolean;
  /** Where unsent text is kept across a restart; give the Composer `key={draftKey}` too. */
  draftKey?: string;
  /** Messages sent while the agent works, waiting their turn (as in Claude chat). */
  queue?: readonly Queued[];
  /** Given: Enter while busy queues the message instead of doing nothing. */
  onQueue?: (text: string, command?: string) => void;
  onUnqueue?: (i: number) => void;
  /** A queued message sent ahead of the rest, at once: what the agent is doing stops for it. */
  onSendNow?: (i: number) => void;
  /** What a new thread is about, as a chip above the box (Mock: Think scope). */
  chip?: React.ReactNode;
  placeholder: string;
  busy: boolean;
  disabled: boolean;
  /** `command` is the agent's own, picked from the `/` list, by what runs it. */
  onSend: (text: string, command?: string) => Promise<boolean>;
  /** The `/` list: whose commands and skills it offers, after the actions Anur can run here. */
  slash?: {
    agent: AgentId;
    actions: readonly SlashAction[];
    commands: readonly AgentCommand[];
  };
  onStop?: () => void;
  sendLabel: string;
  /** Agent, mode and model, on the send button's line, as in the Claude app. */
  pickers?: React.ReactNode;
  /** Who sees the chat: its lock, after the paperclip, with what the chat is and not how it is said. */
  lock?: React.ReactNode;
  attached?: readonly Attachment[];
  /** Files or folders to attach, by full path; none opens the picker. */
  onAttach?: (paths: string[] | null) => void;
  /** The paperclip also brings in a past chat, as a transcript attached like a file (R-D35BYR). */
  pastChats?: boolean;
  /** A copied image pasted into the box, which has no path yet. */
  onAttachImage?: (image: File) => void;
  onUnattach?: (path: string) => void;
  /** Text to add where the cursor is, as a link dropped on the panel. */
  inserted?: { text: string; n: number } | null;
}) {
  /** The past-chat picker, while open: from an agent Anur runs, or from Claude. */
  const [chatsFrom, setChatsFrom] = useState<"agents" | "claude" | null>(null);
  const [text, setText] = useState(() =>
    draftKey ? loadDraft(window.localStorage, draftKey) : "",
  );
  useEffect(() => {
    if (draftKey) saveDraft(window.localStorage, draftKey, text);
  }, [draftKey, text]);
  const box = useRef<HTMLTextAreaElement>(null);
  // Fits what's in it, up to a point, however the text changed: typed, sent, quoted, inserted.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${String(Math.min(el.scrollHeight, 220))}px`;
  }, [text]);
  useEffect(() => {
    if (!inserted) return;
    setText((t) => (t && !/\s$/.test(t) ? `${t} ${inserted.text}` : t + inserted.text));
    box.current?.focus();
  }, [inserted]);
  const canQueue = busy && Boolean(onQueue);
  // With nothing typed there is nothing to send: the button starts voice mode instead, where
  // there is a map or a page to talk to. Switched off or still fetching, it shows faint and
  // opens Settings → Voice, where that is seen to.
  const voice = useVoiceOffer();
  const voiceShown = !noVoice && voice.here && voice.ready !== "absent" && text.trim() === "";
  // Dictation: the microphone's words written into the box after what was there, nothing sent.
  const [dictating, setDictating] = useState(false);
  const dictation = useRef<{ d: Dictation; run: { live: boolean } } | null>(null);
  /** Ends it. Kept, the last words are still written once heard for sure; dropped, the box stays as it is. */
  const endDictation = (drop = false) => {
    const now = dictation.current;
    if (!now) return;
    dictation.current = null;
    setDictating(false);
    if (drop) now.run.live = false;
    void now.d.stop(drop).then(() => {
      now.run.live = false;
    });
  };
  const startDictation = () => {
    const before = text;
    const run = { live: true };
    const d = new Dictation((words) => {
      if (!run.live) return;
      setText(before && !/\s$/.test(before) ? `${before} ${words}` : before + words);
    });
    dictation.current = { d, run };
    setDictating(true);
    box.current?.focus();
    d.start().catch(() => {
      if (dictation.current?.d === d) dictation.current = null;
      run.live = false;
      setDictating(false);
      cantHear();
    });
  };
  const endDictationNow = useRef(endDictation);
  endDictationNow.current = endDictation;
  // Voice mode has the microphone once it is on; and the box going takes its dictation with it.
  useEffect(() => {
    if (voice.on) endDictationNow.current(true);
  }, [voice.on]);
  useEffect(
    () => () => {
      endDictationNow.current(true);
    },
    [],
  );
  // Dictated words grow the box as typed ones do.
  useEffect(() => {
    const el = box.current;
    if (!el || !dictating) return;
    el.style.height = "auto";
    el.style.height = `${String(Math.min(el.scrollHeight, 220))}px`;
  }, [text, dictating]);
  // The `/` list: open while the message is a slash and the start of a name.
  const listId = useId();
  const [slashAt, setSlashAt] = useState(0);
  /** Shut by Escape, or with the box not in use, until the text changes. */
  const [slashShut, setSlashShut] = useState(true);
  const picked = useRef<{ word: string; invoke: string } | null>(null);
  const offered = useMemo(
    () => (slash && !slashShut ? slashItems(text, slash.actions, slash.commands) : []),
    [slash?.actions, slash?.commands, slashShut, text],
  );
  const lit = Math.min(slashAt, Math.max(0, offered.length - 1));
  const pick = (item: SlashItem) => {
    picked.current = item.by === "agent" ? { word: item.word, invoke: item.invoke } : null;
    setText(`${item.word} `);
    box.current?.focus();
  };
  /** The keys the list takes while it's open; true when it took this one. */
  const slashKey = (key: string): boolean => {
    const item = offered[lit];
    if (!item) return false;
    if (key === "ArrowDown") setSlashAt((lit + 1) % offered.length);
    else if (key === "ArrowUp") setSlashAt((lit + offered.length - 1) % offered.length);
    else if (key === "Escape") setSlashShut(true);
    else if (key === "Tab") pick(item);
    else if (key === "Enter") {
      // Typed in full, there is nothing left to pick: it goes, as in a terminal.
      if (item.word === text) {
        picked.current = item.by === "agent" ? { word: item.word, invoke: item.invoke } : null;
        return false;
      }
      pick(item);
    } else return false;
    return true;
  };
  /** The agent's own, picked from the list, while its name still starts the message. */
  const pickedIn = (t: string): string | undefined => {
    const p = picked.current;
    return p && pickHolds(t, p.word) ? p.invoke : undefined;
  };
  const runs = slash ? runsName(text, slash.actions, slash.commands, pickedIn(text)) : null;
  // A text field has one colour for all its text, so a copy behind it shows the name in its own.
  const copy = useRef<HTMLDivElement>(null);
  const alignCopy = () => {
    if (copy.current && box.current) copy.current.scrollTop = box.current.scrollTop;
  };
  useLayoutEffect(alignCopy);
  // A send not yet answered: Enter again must not send the same words twice.
  const sending = useRef(false);
  const send = () => {
    const t = text.trim();
    if (!t || disabled || sending.current) return;
    const p = picked.current;
    const command = pickedIn(t);
    picked.current = null;
    // Sent as it reads now: words still being heard don't come back into the emptied box.
    endDictation(true);
    if (busy) {
      if (!onQueue) return;
      onQueue(t, command);
      setText("");
      return;
    }
    // Sent, it's no longer a draft: a new thread's box goes before the send answers.
    if (draftKey) saveDraft(window.localStorage, draftKey, "");
    // The box empties at once, so the Enter is seen to have worked.
    sending.current = true;
    setText("");
    void onSend(t, command)
      .catch(() => false)
      .then((ok) => {
        sending.current = false;
        if (ok) return;
        // Not sent: the words come back, ahead of anything typed since.
        setText((now) => (now.trim() ? `${t}\n\n${now}` : t));
        if (p && command) picked.current = p;
        if (draftKey) saveDraft(window.localStorage, draftKey, t);
      });
  };
  const edit = (i: number) => {
    const q = queue[i];
    if (!q) return;
    onUnqueue?.(i);
    if (q.files.length) onAttach?.(q.files.map((f) => f.path));
    setText((t) => (t.trim() ? `${t.trimEnd()}\n\n${q.text}` : q.text));
    box.current?.focus();
  };
  const stop = () => {
    // Stopping takes back what's queued too: it returns to the box, unsent.
    for (let i = queue.length - 1; i >= 0; i--) edit(i);
    onStop?.();
  };
  return (
    <>
      {queue.length > 0 ? (
        <div className="think-queue" aria-label="Queued messages">
          {queue.map((q, i) => (
            // As a sent message: the words, and under them on hover what can be done with them.
            <div className="think-queued-wrap" key={q.id}>
              <div className="think-queued">
                {q.text}
                {q.files.length ? (
                  <span className="think-queued-files">
                    {q.files.map((f) => f.name).join(", ")}
                  </span>
                ) : null}
              </div>
              <div className="think-queued-actions">
                {onSendNow ? (
                  <button
                    type="button"
                    className="think-queued-now"
                    title="Stop what the agent is doing and send this now"
                    onClick={() => {
                      onSendNow(i);
                    }}
                  >
                    Send now
                  </button>
                ) : null}
                <button
                  type="button"
                  aria-label="Edit"
                  title="Edit"
                  onClick={() => {
                    edit(i);
                  }}
                >
                  <Icon name="edit" />
                </button>
                <button
                  type="button"
                  aria-label="Remove"
                  title="Remove"
                  onClick={() => {
                    onUnqueue?.(i);
                  }}
                >
                  <Icon name="close" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
      <div className="think-composer">
        {chip ? <div className="think-scope-row">{chip}</div> : null}
        {attached.length > 0 ? (
          <ul className="think-attachments" aria-label="Attached">
            {attached.map((a) => (
              <li key={a.path}>
                <FileCard
                  path={a.path}
                  onRemove={() => {
                    onUnattach?.(a.path);
                  }}
                />
              </li>
            ))}
          </ul>
        ) : null}
        {slash && offered.length > 0 ? (
          <SlashList id={listId} items={offered} at={lit} agent={slash.agent} onPick={pick} />
        ) : null}
        <div className="think-field">
          {runs ? (
            <div className="think-input think-field-copy" aria-hidden="true" ref={copy}>
              {text.slice(0, runs.from)}
              <span className="think-runs">{text.slice(runs.from, runs.to)}</span>
              {/* A last empty line has height only with something on it. */}
              {`${text.slice(runs.to)}\u200b`}
            </div>
          ) : null}
          <textarea
            autoComplete="off"
            ref={box}
            onScroll={alignCopy}
            onPaste={(e) => {
              // Files copied in Finder paste as attachments; text pastes as text.
              const all = [...e.clipboardData.files];
              const files = all.map((f) => anur.pathOf(f)).filter(Boolean);
              if (files.length && onAttach) {
                e.preventDefault();
                onAttach(files);
                return;
              }
              // A copied image, such as a screenshot, has no file behind it: it is attached too.
              // Copied along with text, as cells from a sheet are, the text is what pastes.
              const images = all.filter((f) => f.type.startsWith("image/"));
              if (!images.length || !onAttachImage || e.clipboardData.getData("text/plain")) return;
              e.preventDefault();
              images.forEach(onAttachImage);
            }}
            className={`think-input${runs ? " think-input-over" : ""}`}
            placeholder={placeholder}
            aria-label={placeholder}
            value={text}
            rows={2}
            disabled={disabled}
            onChange={(e) => {
              // Typing ends dictation: the box is the person's own again.
              endDictation(true);
              setText(e.target.value);
              setSlashShut(false);
              setSlashAt(0);
            }}
            onBlur={() => {
              setSlashShut(true);
            }}
            {...(offered.length > 0
              ? {
                  role: "combobox",
                  "aria-expanded": true,
                  "aria-controls": listId,
                  "aria-activedescendant": `${listId}-${String(lit)}`,
                }
              : {})}
            onKeyDown={(e) => {
              if (!e.nativeEvent.isComposing && !e.shiftKey && slashKey(e.key)) {
                e.preventDefault();
                // Escape shuts the list alone, never what the agent is doing.
                e.stopPropagation();
                return;
              }
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
          />
        </div>
        <div className="think-composer-foot">
          {onAttach ? (
            <button
              type="button"
              className="think-attach"
              aria-label={pastChats ? "Attach" : "Attach files or folders"}
              title={
                pastChats
                  ? "Attach files, folders or a past chat (or drop files here)"
                  : "Attach files or folders (or drop them here)"
              }
              disabled={disabled}
              onClick={(e) => {
                if (!pastChats) {
                  onAttach(null);
                  return;
                }
                // Opens from the button, not wherever macOS last saw the pointer.
                const r = e.currentTarget.getBoundingClientRect();
                void anur
                  .call("menu:popup", {
                    at: { x: Math.round(r.left), y: Math.round(r.bottom + 4) },
                    items: [
                      { id: "files", label: "Files or folders…" },
                      { separator: true },
                      { id: "agents", label: "A past chat…" },
                      { id: "claude", label: "A chat from Claude…" },
                    ],
                  })
                  .then(({ id }) => {
                    if (id === "files") onAttach(null);
                    else if (id === "agents" || id === "claude") setChatsFrom(id);
                  });
              }}
            >
              <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
                <path
                  d="M13.5 7.5 8 13a3.5 3.5 0 0 1-5-5l6-6a2.3 2.3 0 0 1 3.3 3.3L6.4 11.2a1.2 1.2 0 0 1-1.7-1.7L10 4.2"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          ) : null}
          {lock}
          <div className="think-pickers">{pickers}</div>
          {voice.ready !== "absent" && !voice.on ? (
            <button
              type="button"
              className={`think-mic${dictating ? " on" : voice.ready === "ready" ? "" : " off"}`}
              aria-pressed={voice.ready === "ready" ? dictating : undefined}
              aria-label={
                dictating
                  ? "Stop dictating"
                  : voice.ready === "ready"
                    ? "Dictate"
                    : "Turn on dictation"
              }
              title={
                dictating
                  ? "Stop dictating"
                  : voice.ready === "ready"
                    ? "Dictate: your words are written here, not sent"
                    : voice.ready === "getting"
                      ? "Voice mode is still downloading: see Settings"
                      : "Dictation needs voice mode: turn it on in Settings"
              }
              disabled={disabled && voice.ready === "ready"}
              onClick={() => {
                if (voice.ready !== "ready") openVoiceSettings();
                else if (dictating) endDictation();
                else startDictation();
              }}
            >
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <rect
                  x="5.75"
                  y="1.75"
                  width="4.5"
                  height="7.5"
                  rx="2.25"
                  stroke="currentColor"
                  strokeWidth="1.4"
                />
                <path
                  d="M3.5 7.5a4.5 4.5 0 0 0 9 0M8 12v2.25"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          ) : null}
          {busy && onStop && !(canQueue && text.trim()) ? (
            <button
              type="button"
              className="think-send think-stop"
              aria-label="Stop"
              title="Stop (Esc)"
              onClick={stop}
            >
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                <rect x="1" y="1" width="10" height="10" rx="2" fill="currentColor" />
              </svg>
            </button>
          ) : voiceShown ? (
            <button
              type="button"
              className={`think-send think-voice${voice.on ? " on" : voice.ready === "ready" ? "" : " off"}`}
              aria-pressed={voice.ready === "ready" ? voice.on : undefined}
              aria-label={
                voice.on
                  ? "End voice mode"
                  : voice.ready === "ready"
                    ? "Voice mode"
                    : "Turn on voice mode"
              }
              title={
                voice.on
                  ? "End voice mode"
                  : voice.ready === "ready"
                    ? "Talk instead of typing"
                    : voice.ready === "getting"
                      ? "Voice mode is still downloading: see Settings"
                      : "Voice mode is off: turn it on in Settings"
              }
              onClick={() => {
                if (voice.ready !== "ready") openVoiceSettings();
                else toggleVoice(voiceChat);
              }}
            >
              <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
                <path
                  d="M2 7.2v1.6M5 5v6M8 2.5v11M11 5v6M14 7.2v1.6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          ) : (
            <button
              type="button"
              className={`think-send${text.trim() && !disabled ? " ready" : ""}`}
              aria-label={canQueue ? "Queue" : sendLabel}
              title={canQueue ? "Queue (Enter)" : `${sendLabel} (Enter)`}
              disabled={disabled || text.trim() === ""}
              onClick={send}
            >
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                <path
                  d="M7 12V2M2.5 6.5 7 2l4.5 4.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          )}
        </div>
      </div>
      {chatsFrom && onAttach ? (
        <PastChats
          from={chatsFrom}
          onAttach={(p) => {
            onAttach([p]);
          }}
          onClose={() => {
            setChatsFrom(null);
            box.current?.focus();
          }}
        />
      ) : null}
    </>
  );
}
