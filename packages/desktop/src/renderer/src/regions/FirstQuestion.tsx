/**
 * A blank tab (30.51): what's on the person's mind, turned into a map, or
 * Map it myself for an empty one, agent or none. Any exercise, so it never
 * speaks of notes: a space can have none.
 */
import { useEffect, useRef, useState } from "react";
import type { AgentSignIn, SessionOption } from "../../../shared/ipc-contract.ts";
import { AGENTS, type AgentId } from "../../../shared/agents.ts";
import { anur } from "../bridge.ts";
import { type MapTemplate, sendable, TEMPLATES } from "../layout/first-question.ts";
import {
  AgentPicker,
  OptionPicker,
  openAgents,
  pickBeforeSession,
  SignInCard,
  withPicks,
} from "./AgentPicker.tsx";
import { keptFor } from "./agent-picks-pref.ts";
import { TemplateChips } from "./TemplateChips.tsx";
import { loadDraft, saveDraft } from "./think-memory.ts";

/** The agent last found, so a new tab's box is there to type in at once. */
let found: AgentId | null | undefined;
/** The agents on and ready, last found: the agent menu, as a side chat's. */
let foundReady: AgentId[] = [];

export type Asked = {
  question: string;
  agent: AgentId;
  options: SessionOption[];
  /** The template picked under the box (35.1), whose boxes the new map starts with. */
  template: MapTemplate | null;
};

export function FirstQuestion({
  onAsk,
  onByHand,
  draftKey,
  first,
  teamTemplates = [],
}: {
  /** Map it myself: this tab becomes the empty map, ready for its name. */
  onByHand: () => void;
  /** Where this tab keeps what's typed and not sent. */
  draftKey: string;
  /** This person's first time: said then, and not on every tab after. */
  first: boolean;
  /** The team's own templates, from docs in `templates/` (35.1), after the built-in ones. */
  teamTemplates?: readonly MapTemplate[];
  /** Resolves with what went wrong, or null once the map is made. */
  onAsk: (asked: Asked) => Promise<string | null>;
}) {
  /** The agent to ask; null when none is on and ready, undefined until known. */
  const [agent, setAgent] = useState<AgentId | null | undefined>(found);
  const [ready, setReady] = useState<AgentId[]>(foundReady);
  /** The agent picked here, kept while it stays on and ready. */
  const picked = useRef<AgentId | null>(null);
  const [options, setOptions] = useState<SessionOption[]>([]);
  const [auth, setAuth] = useState<AgentSignIn | null>(null);
  const [text, setText] = useState(() => loadDraft(window.localStorage, draftKey));
  const [busy, setBusy] = useState(false);
  const templates = [...TEMPLATES, ...teamTemplates];
  /** The template picked, kept while the box still holds its opening line. */
  const [chosen, setChosen] = useState<MapTemplate | null>(null);
  const template = chosen && text.startsWith(chosen.begins) ? chosen : null;
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let current = true;
    const read = () => {
      void Promise.all([anur.call("agents:list", {}), anur.call("settings:get", {})]).then(
        ([a, s]) => {
          if (!current) return;
          const on = a.agents.filter((r) => r.on && r.ready && !r.soon).map((r) => r.id);
          foundReady = on;
          found = on.includes(s.defaultAgent) ? s.defaultAgent : (on[0] ?? null);
          setReady(on);
          setAgent(picked.current && on.includes(picked.current) ? picked.current : found);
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
      if (current) setOptions(keptFor(r.options, agent));
    });
    const readAuth = () => {
      void anur.call("agent:auth", { agent }).then((e) => {
        if (current) setAuth((now) => now ?? e);
      });
      // Its choices too, if none could be read before it was signed in.
      void anur.call("agent:options", { agent }).then((r) => {
        if (current) setOptions((now) => (now.length > 0 ? now : keptFor(r.options, agent)));
      });
    };
    readAuth();
    // Signed in meanwhile, in a terminal: asking reads it again, and the event says.
    window.addEventListener("focus", readAuth);
    const offOptions = anur.on("agent:options", (e) => {
      if (e.agent === agent) setOptions((now) => withPicks(keptFor(e.options, agent), now));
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
    if (!sendable(text, templates) || !agent || busy) return;
    setBusy(true);
    setError(null);
    saveDraft(window.localStorage, draftKey, "");
    void onAsk({ question, agent, options, template }).then((problem) => {
      if (problem === null) return;
      saveDraft(window.localStorage, draftKey, text);
      setBusy(false);
      setError(problem);
    });
  };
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
            ? "Connect an agent to turn what's on your mind into a map."
            : "Anur turns it into a mind map you can build on."}
        </p>
        {agent === undefined ? null : agent === null ? (
          <>
            <div className="first-question-actions">
              <button
                type="button"
                className="primary-button"
                onClick={() => {
                  window.dispatchEvent(
                    new CustomEvent("anur:open-settings", { detail: { section: "agent" } }),
                  );
                }}
              >
                Connect an agent
              </button>
              {byHand}
            </div>
          </>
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
                <span className="think-pickers first-question-picks">
                  {/* The agent, its model, effort and mode, as a side chat's Ask box offers them. */}
                  {ready.length > 1 ? (
                    <AgentPicker
                      value={agent}
                      agents={ready}
                      disabled={busy}
                      onChange={(next) => {
                        picked.current = next;
                        setAgent(next);
                      }}
                    />
                  ) : (
                    <span>{AGENTS[agent].name}</span>
                  )}
                  {options.map((o) => (
                    <OptionPicker
                      key={o.id}
                      option={o}
                      // One agent, so no agent menu: the model menu leads to the others.
                      onMore={o.id === "model" && ready.length <= 1 ? openAgents : null}
                      disabled={busy}
                      onChange={(value) => {
                        pickBeforeSession(agent, o.id, value, setOptions);
                      }}
                    />
                  ))}
                </span>
                <button
                  type="button"
                  className={`think-send${sendable(text, templates) && !busy ? " ready" : ""}`}
                  aria-label="Map it"
                  title="Map it (Enter)"
                  disabled={busy || !sendable(text, templates)}
                  onClick={send}
                >
                  ↑
                </button>
              </div>
            </div>
            <TemplateChips
              templates={templates}
              chosen={template?.id ?? null}
              disabled={busy}
              onChoose={(t) => {
                setChosen(t);
                setText(t.begins);
                requestAnimationFrame(() => {
                  box.current?.focus();
                  box.current?.setSelectionRange(t.begins.length, t.begins.length);
                });
              }}
            />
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
