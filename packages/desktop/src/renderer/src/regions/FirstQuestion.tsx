/**
 * A blank tab (30.51): what's on the person's mind, turned into a map, or
 * Map it myself for an empty one, agent or none. Any exercise, so it never
 * speaks of notes: a space can have none.
 */
import { useEffect, useRef, useState } from "react";
import type { AgentRow, AgentSignIn, SessionOption } from "../../../shared/ipc-contract.ts";
import { AGENTS, type AgentId } from "../../../shared/agents.ts";
import { anur } from "../bridge.ts";
import { sendable, STARTERS } from "../layout/first-question.ts";
import { SignInCard, withPicks } from "./AgentPicker.tsx";
import { loadDraft, saveDraft } from "./think-memory.ts";
import { openConnect } from "./ConnectWindow.tsx";

/** The agent last found, so a new tab's box is there to type in at once. */
let found: AgentId | null | undefined;

export type Asked = { question: string; agent: AgentId; options: SessionOption[] };

export function FirstQuestion({
  onAsk,
  onByHand,
  draftKey,
  first,
}: {
  /** Map it myself: this tab becomes the empty map, ready for its name. */
  onByHand: () => void;
  /** Where this tab keeps what's typed and not sent. */
  draftKey: string;
  /** This person's first time: said then, and not on every tab after. */
  first: boolean;
  /** Resolves with what went wrong, or null once the map is made. */
  onAsk: (asked: Asked) => Promise<string | null>;
}) {
  /** The agent to ask; null when none is on and ready, undefined until known. */
  const [agent, setAgent] = useState<AgentId | null | undefined>(found);
  /** The agent to install, when none is on this computer to connect. */
  const [toInstall, setToInstall] = useState<AgentRow | null>(null);
  const [options, setOptions] = useState<SessionOption[]>([]);
  const [auth, setAuth] = useState<AgentSignIn | null>(null);
  const [text, setText] = useState(() => loadDraft(window.localStorage, draftKey));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let current = true;
    const read = () => {
      void Promise.all([anur.call("agents:list", {}), anur.call("settings:get", {})]).then(
        ([a, s]) => {
          if (!current) return;
          const ready = a.agents.filter((r) => r.on && r.ready && !r.soon).map((r) => r.id);
          found = ready.includes(s.defaultAgent) ? s.defaultAgent : (ready[0] ?? null);
          setAgent(found);
          setToInstall(
            a.agents.some((r) => r.ready) ? null : (a.agents.find((r) => r.install) ?? null),
          );
        },
      );
    };
    read();
    window.addEventListener("anur:settings-changed", read);
    // Installed meanwhile, in a terminal or a browser: seen on coming back.
    window.addEventListener("focus", read);
    const off = anur.on("agents:changed", read);
    return () => {
      current = false;
      window.removeEventListener("anur:settings-changed", read);
      window.removeEventListener("focus", read);
      off();
    };
  }, []);
  useEffect(() => {
    if (!agent) return;
    let current = true;
    setOptions([]);
    setAuth(null);
    void anur.call("agent:options", { agent }).then((r) => {
      if (current) setOptions(r.options);
    });
    const readAuth = () => {
      void anur.call("agent:auth", { agent }).then((e) => {
        if (current) setAuth((now) => now ?? e);
      });
    };
    readAuth();
    // Signed in meanwhile, in a terminal: asking reads it again, and the event says.
    window.addEventListener("focus", readAuth);
    const offOptions = anur.on("agent:options", (e) => {
      if (e.agent === agent) setOptions((now) => withPicks(e.options, now));
    });
    const offAuth = anur.on("agent:auth", (e) => {
      if (e.agent === agent) setAuth(e);
    });
    return () => {
      current = false;
      window.removeEventListener("focus", readAuth);
      offOptions();
      offAuth();
    };
  }, [agent]);

  useEffect(() => {
    saveDraft(window.localStorage, draftKey, text);
  }, [draftKey, text]);
  const send = () => {
    const question = text.trim();
    if (!sendable(text) || !agent || busy) return;
    setBusy(true);
    setError(null);
    saveDraft(window.localStorage, draftKey, "");
    void onAsk({ question, agent, options }).then((problem) => {
      if (problem === null) return;
      saveDraft(window.localStorage, draftKey, text);
      setBusy(false);
      setError(problem);
    });
  };
  const mode = options.find((o) => o.choices.some((c) => c.value === "plan"));
  const modeName = mode?.choices.find((c) => c.value === mode.current)?.name;

  const byHand = (
    <button type="button" className="first-question-hand" onClick={onByHand}>
      Map it myself
    </button>
  );
  return (
    <div className="map first-question">
      <div className="first-question-in">
        <h1>What&apos;s on your mind?</h1>
        <p className="first-question-why">
          {agent === null
            ? toInstall
              ? "Connect Claude Code to turn it into a mind map."
              : "Connect an agent to turn what's on your mind into a map."
            : auth?.agent === "claude-code" && auth.auth.state === "unauthenticated"
              ? "Connect Claude Code to turn it into a mind map."
              : "Anur turns it into a mind map you can build on."}
        </p>
        {agent === undefined ? null : agent === null ? (
          <>
            <div className="first-question-actions">
              <button
                type="button"
                className="primary-button"
                onClick={() => {
                  if (toInstall) openConnect();
                  else
                    window.dispatchEvent(
                      new CustomEvent("anur:open-settings", { detail: { section: "agent" } }),
                    );
                }}
              >
                {toInstall ? "Connect Claude Code" : "Connect an agent"}
              </button>
              {byHand}
            </div>
          </>
        ) : auth?.agent === "claude-code" && auth.auth.state === "unauthenticated" ? (
          <div className="first-question-actions">
            <button type="button" className="primary-button" onClick={openConnect}>
              Connect Claude Code
            </button>
            {byHand}
          </div>
        ) : auth?.auth.state === "unauthenticated" ? (
          <>
            <SignInCard e={auth} />
            <div className="first-question-actions">{byHand}</div>
          </>
        ) : (
          <>
            <div className="first-question-box">
              <textarea
                ref={box}
                autoFocus
                rows={2}
                aria-label="What's on your mind"
                placeholder="An idea, a plan, a problem, or everything in your head…"
                value={text}
                readOnly={busy}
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
              <div className="first-question-foot">
                <span>{modeName ? `${AGENTS[agent].name} · ${modeName}` : AGENTS[agent].name}</span>
                <button
                  type="button"
                  className={`think-send${sendable(text) && !busy ? " ready" : ""}`}
                  aria-label="Map it"
                  title="Map it (Enter)"
                  disabled={busy || !sendable(text)}
                  onClick={send}
                >
                  ↑
                </button>
              </div>
            </div>
            <div className="first-question-starters">
              {STARTERS.map(({ label, begins }) => (
                <button
                  key={label}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setText(begins);
                    requestAnimationFrame(() => {
                      box.current?.focus();
                      box.current?.setSelectionRange(begins.length, begins.length);
                    });
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="first-question-actions">{byHand}</div>
            {first && agent === "claude-code" ? (
              <p className="first-question-chat">
                Already talking it through in Claude Code? Type <code>/anur map</code> there to
                bring it here.
              </p>
            ) : null}
          </>
        )}
        {error ? (
          <p className="first-question-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
