/**
 * Think's box for writing to the agent: text, attachments and the queue of messages waiting their turn.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { loadDraft, saveDraft } from "./think-memory.ts";
import { anur } from "../bridge.ts";
import { Icon, type Attachment, type Queued, FileCard } from "./think-parts.tsx";
import { PastChats } from "./PastChats.tsx";

export function Composer({
  placeholder,
  busy,
  disabled,
  onSend,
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
}: {
  /** Where unsent text is kept across a restart; give the Composer `key={draftKey}` too. */
  draftKey?: string;
  /** Messages sent while the agent works, waiting their turn (as in Claude chat). */
  queue?: readonly Queued[];
  /** Given: Enter while busy queues the message instead of doing nothing. */
  onQueue?: (text: string) => void;
  onUnqueue?: (i: number) => void;
  /** A queued message sent ahead of the rest, at once: what the agent is doing stops for it. */
  onSendNow?: (i: number) => void;
  /** What a new thread is about, as a chip above the box (Mock: Think scope). */
  chip?: React.ReactNode;
  placeholder: string;
  busy: boolean;
  disabled: boolean;
  onSend: (text: string) => Promise<boolean>;
  onStop?: () => void;
  sendLabel: string;
  /** Agent, mode and model, on the send button's line, as in the Claude app. */
  pickers?: React.ReactNode;
  /** Who sees the chat: its lock, beside send. */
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
  // A send not yet answered: Enter again must not send the same words twice.
  const sending = useRef(false);
  const send = () => {
    const t = text.trim();
    if (!t || disabled || sending.current) return;
    if (busy) {
      if (!onQueue) return;
      onQueue(t);
      setText("");
      return;
    }
    // Sent, it's no longer a draft: a new thread's box goes before the send answers.
    if (draftKey) saveDraft(window.localStorage, draftKey, "");
    // The box empties at once, so the Enter is seen to have worked.
    sending.current = true;
    setText("");
    void onSend(t)
      .catch(() => false)
      .then((ok) => {
        sending.current = false;
        if (ok) return;
        // Not sent: the words come back, ahead of anything typed since.
        setText((now) => (now.trim() ? `${t}\n\n${now}` : t));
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
        <textarea
          autoComplete="off"
          ref={box}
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
          className="think-input"
          placeholder={placeholder}
          aria-label={placeholder}
          value={text}
          rows={2}
          disabled={disabled}
          onChange={(e) => {
            setText(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
        />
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
          <div className="think-pickers">{pickers}</div>
          {lock}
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
