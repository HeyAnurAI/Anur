/**
 * A blank tab (30.51): what's on the person's mind, turned into a map, or
 * Map it myself for an empty one, agent or none. Any exercise, so it never
 * speaks of notes: a space can have none.
 */
import { useEffect, useRef, useState } from "react";
import type { AgentRow, AgentSignIn, SessionOption } from "../../../shared/ipc-contract.ts";
import { AGENTS, type AgentId } from "../../../shared/agents.ts";
import { anur } from "../bridge.ts";
import { exampleAt, type MapTemplate, sendable } from "../layout/first-question.ts";
import { exampleWaits, firstMapMade } from "../layout/welcome.ts";
import { ALL_TEMPLATES } from "../layout/template-catalog.ts";
import {
  type Notes,
  notesSize,
  readNotes,
  takesNotes,
  type Upload,
  UPLOAD_MAX,
  uploadOf,
} from "../layout/notes-file.ts";
import {
  AgentPicker,
  OptionsPicker,
  openAgents,
  pickBeforeSession,
  SignInCard,
  withPicks,
} from "./AgentPicker.tsx";
import { AgentMark } from "./AgentMark.tsx";
import { keptFor } from "./agent-picks-pref.ts";
import { NewTabBackdrop } from "./NewTabBackdrop.tsx";
import { NewTabSteps } from "./NewTabSteps.tsx";
import { TemplateChips } from "./TemplateChips.tsx";
import { loadDraft, saveDraft } from "./think-memory.ts";
import { openConnect } from "./ConnectWindow.tsx";

/** Rows dragged from the files panel carry their full paths as this type. */
const PANEL_PATHS = "application/x-anur-files";
/** How long a file may take to read before the agent is given it to read instead. */
const READ_MS = 15_000;

function withinTime<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, no) =>
      setTimeout(() => {
        no(new Error("took too long"));
      }, ms),
    ),
  ]);
}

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
  /** Files of notes dropped or pasted on the box (35.2), read as text. */
  notes: Notes[];
  /** Files the agent reads itself, by full path (Mac): as a chat's attachments. */
  files: string[];
  /** Files the agent reads itself, sent to Anur Connect (web, 35.7): what the page can't read. */
  uploads: Upload[];
};

export function FirstQuestion({
  onAsk,
  onByHand,
  draftKey,
  first,
  teamTemplates = [],
  takesUploads = false,
}: {
  /**
   * Map it myself: this tab becomes the map, with no agent. Empty and ready for
   * its name, or with a template picked, its boxes under the template's name.
   */
  onByHand: (template: MapTemplate | null) => void;
  /** Where this tab keeps what's typed and not sent. */
  draftKey: string;
  /** This person's first time: said then, and not on every tab after. */
  first: boolean;
  /** The team's own templates, from docs in `templates/` (35.1), after the built-in ones. */
  teamTemplates?: readonly MapTemplate[];
  /** Anur Connect keeps files for the agent (web, 35.7), so what the page can't read goes to it. */
  takesUploads?: boolean;
  /** Resolves with what went wrong, or null once the map is made. */
  onAsk: (asked: Asked) => Promise<string | null>;
}) {
  /** The agent to ask; null when none is on and ready, undefined until known. */
  const [agent, setAgent] = useState<AgentId | null | undefined>(found);
  /** The agent to install, when none is on this computer to connect. */
  const [toInstall, setToInstall] = useState<AgentRow | null>(null);
  const [ready, setReady] = useState<AgentId[]>(foundReady);
  /** The agent picked here, kept while it stays on and ready. */
  const picked = useRef<AgentId | null>(null);
  const [options, setOptions] = useState<SessionOption[]>([]);
  const [auth, setAuth] = useState<AgentSignIn | null>(null);
  const [text, setText] = useState(() => loadDraft(window.localStorage, draftKey));
  const [busy, setBusy] = useState(false);
  const templates = [...ALL_TEMPLATES, ...teamTemplates];
  /** The template picked, kept while the box still holds its opening line. */
  /**
   * Picked over words already typed (36.7), the template keeps them as they are
   * and holds while there are any; picked on an empty box, it puts its opening
   * line there and holds while the box still starts with it.
   */
  const [chosen, setChosen] = useState<{ t: MapTemplate; over: boolean } | null>(null);
  /** "Try an example" shows until this person's first map; each click gives the next example. */
  const [tries] = useState(() => exampleWaits(window.localStorage));
  const tried = useRef(0);
  const template =
    chosen && (chosen.over ? text.trim() !== "" : text.startsWith(chosen.t.begins))
      ? chosen.t
      : null;
  /** Notes dropped or pasted on the box (35.2), and whether a drag is over it. */
  const [notes, setNotes] = useState<Notes[]>([]);
  /** Files the agent reads itself, by path (Mac): ones the page can't, and drags from the files panel. */
  const [paths, setPaths] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  /** Files being read now, shown at once with how far each has got (pages, for a PDF). */
  const [reading, setReading] = useState<{ id: number; name: string; done: number; of: number }[]>(
    [],
  );
  const readId = useRef(0);
  /** Files for the agent to read itself, on the web (35.7). */
  const [uploads, setUploads] = useState<Upload[]>([]);
  /** A file the page can't read, sent to Connect for the agent; or why it can't be. */
  const upload = (f: File, why: string) => {
    if (!takesUploads) {
      setError(why);
      return;
    }
    if (f.size > UPLOAD_MAX) {
      setError(`${f.name} is over 15 MB. Send a smaller copy, or open it in Anur for Mac.`);
      return;
    }
    void uploadOf(f).then((u) => {
      if (u) setUploads((now) => [...now.filter((x) => x.name !== u.name), u]);
    });
  };
  const addPaths = (more: readonly string[]) => {
    if (more.length) setPaths((now) => [...now, ...more.filter((p) => !now.includes(p))]);
  };
  const takeFiles = (files: readonly File[]) => {
    if (!files.length) return false;
    for (const f of files) {
      const at = anur.pathOf(f);
      if (!takesNotes(f.name)) {
        // The agent reads what the page can't, as a chat's attachment (Mac); the web has no path.
        if (at) addPaths([at]);
        else upload(f, "Drop notes as .txt, .md, .csv, .docx or .pdf.");
        continue;
      }
      const id = ++readId.current;
      setReading((now) => [...now, { id, name: f.name, done: 0, of: 0 }]);
      const progress = (done: number, of: number) => {
        setReading((now) => now.map((r) => (r.id === id ? { ...r, done, of } : r)));
      };
      void withinTime(readNotes(f, progress), READ_MS)
        .catch(() => null)
        .then((n) => {
          setReading((now) => now.filter((r) => r.id !== id));
          if (n && n.text.trim()) {
            setNotes((now) => [...now.filter((m) => m.name !== n.name), n]);
          } else if (at) addPaths([at]);
          // Read and empty, a PDF of page pictures, or unreadable: the agent reads it (35.7).
          else
            upload(
              f,
              n
                ? `${f.name} is pictures of pages, with no text to read here. Update Anur Connect to send it to your agent, or paste its text.`
                : `Anur couldn't read ${f.name}.`,
            );
        });
    }
    return true;
  };
  const canSend =
    reading.length === 0 &&
    (notes.length > 0 || paths.length > 0 || uploads.length > 0 || sendable(text, templates));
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
    if (!canSend || !agent || busy) return;
    setBusy(true);
    setError(null);
    firstMapMade(window.localStorage);
    saveDraft(window.localStorage, draftKey, "");
    void onAsk({ question, agent, options, template, notes, files: paths, uploads }).then(
      (problem) => {
        if (problem === null) return;
        saveDraft(window.localStorage, draftKey, text);
        setBusy(false);
        setError(problem);
      },
    );
  };
  const byHand = (
    <button
      type="button"
      className="first-question-hand"
      onClick={() => {
        firstMapMade(window.localStorage);
        onByHand(template);
      }}
    >
      {template ? `Map it myself with ${template.label}` : "Map it myself"}
    </button>
  );
  /** With no agent to ask, a template starts the map at once, by hand. */
  const byHandChips = (
    <TemplateChips
      builtIn={ALL_TEMPLATES}
      team={teamTemplates}
      chosen={null}
      disabled={false}
      moves={false}
      onChoose={(t) => {
        firstMapMade(window.localStorage);
        onByHand(t);
      }}
    />
  );
  return (
    <div className="map first-question">
      <NewTabBackdrop />
      <div className="first-question-in">
        <h1>A mind map that executes</h1>
        {agent === null ? (
          <p className="first-question-why">
            {toInstall
              ? "Connect Claude Code to turn it into a mind map."
              : "Connect an agent to turn what's on your mind into a map."}
          </p>
        ) : auth?.agent === "claude-code" && auth.auth.state === "unauthenticated" ? (
          <p className="first-question-why">Connect Claude Code to turn it into a mind map.</p>
        ) : null}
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
            <NewTabSteps />
            {byHandChips}
          </>
        ) : auth?.agent === "claude-code" && auth.auth.state === "unauthenticated" ? (
          <>
            <div className="first-question-actions">
              <button type="button" className="primary-button" onClick={openConnect}>
                Connect Claude Code
              </button>
              {byHand}
            </div>
            <NewTabSteps />
          </>
        ) : auth?.auth.state === "unauthenticated" ? (
          <>
            <SignInCard e={auth} />
            <div className="first-question-actions">{byHand}</div>
            <NewTabSteps />
            {byHandChips}
          </>
        ) : (
          <>
            <div
              className={`first-question-box${over ? " dropping" : ""}`}
              onDragOver={(e) => {
                const t = e.dataTransfer.types;
                if (!t.includes("Files") && !t.includes(PANEL_PATHS)) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "copy";
                setOver(true);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
              }}
              onDrop={(e) => {
                setOver(false);
                const dt = e.dataTransfer;
                if (takeFiles([...dt.files])) {
                  e.preventDefault();
                  return;
                }
                // Rows dragged from the files panel: their full paths, for the agent to read.
                if (dt.types.includes(PANEL_PATHS)) {
                  e.preventDefault();
                  try {
                    const listed: unknown = JSON.parse(dt.getData(PANEL_PATHS));
                    if (Array.isArray(listed))
                      addPaths(listed.filter((p): p is string => typeof p === "string"));
                  } catch {
                    // Not a list of paths.
                  }
                }
              }}
            >
              {notes.length + paths.length + uploads.length + reading.length > 0 ? (
                <ul className="think-attachments" aria-label="Notes">
                  {uploads.map((u) => (
                    <li key={`up-${u.name}`}>
                      <span className="think-chip" title={u.name}>
                        <span className="notes-name">{u.name}</span>
                        <span className="notes-detail">for your agent</span>
                        <button
                          type="button"
                          aria-label={`Remove ${u.name}`}
                          disabled={busy}
                          onClick={() => {
                            setUploads((now) => now.filter((m) => m.name !== u.name));
                          }}
                        >
                          ×
                        </button>
                      </span>
                    </li>
                  ))}
                  {reading.map((r) => (
                    <li key={`reading-${String(r.id)}`}>
                      <span className="think-chip notes-reading" role="status">
                        <span className="notes-name">{r.name}</span>
                        <span className="notes-detail">
                          {r.of > 1
                            ? `Reading page ${String(Math.min(r.done + 1, r.of))} of ${String(r.of)}`
                            : "Reading…"}
                        </span>
                        <span
                          className={`notes-bar${r.of > 0 ? "" : " busy"}`}
                          style={
                            r.of > 0
                              ? { width: `${String(Math.max(8, (100 * r.done) / r.of))}%` }
                              : undefined
                          }
                        />
                      </span>
                    </li>
                  ))}
                  {paths.map((p) => (
                    <li key={p}>
                      <span className="think-chip" title={p}>
                        {p.split("/").at(-1)}
                        <button
                          type="button"
                          aria-label={`Remove ${p.split("/").at(-1) ?? p}`}
                          disabled={busy}
                          onClick={() => {
                            setPaths((now) => now.filter((m) => m !== p));
                          }}
                        >
                          ×
                        </button>
                      </span>
                    </li>
                  ))}
                  {notes.map((n) => (
                    <li key={n.name}>
                      <span
                        className="think-chip"
                        title={n.cut ? "Long: the start is sent" : n.name}
                      >
                        <span className="notes-name">{n.name}</span>
                        <span className="notes-detail">{notesSize(n)}</span>
                        <button
                          type="button"
                          aria-label={`Remove ${n.name}`}
                          disabled={busy}
                          onClick={() => {
                            setNotes((now) => now.filter((m) => m.name !== n.name));
                          }}
                        >
                          ×
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <textarea
                autoComplete="off"
                ref={box}
                autoFocus
                rows={2}
                aria-label="What's on your mind"
                placeholder="An idea, a plan, a problem, or notes to paste or drop here…"
                value={text}
                readOnly={busy}
                onChange={(e) => {
                  setText(e.target.value);
                }}
                onPaste={(e) => {
                  // A file copied in Finder comes as notes; text pastes as text.
                  if (takeFiles([...e.clipboardData.files])) e.preventDefault();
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
                    // One agent on: its mark alone, as the picker shows it, its name on hover.
                    <span className="think-pick think-pick-only" title={AGENTS[agent].name}>
                      <AgentMark agent={agent} />
                    </span>
                  )}
                  <OptionsPicker
                    options={options}
                    // One agent, so no agent menu: this one leads to the others.
                    onMore={ready.length <= 1 ? openAgents : null}
                    disabled={busy}
                    onChange={(id, value) => {
                      pickBeforeSession(agent, id, value, setOptions);
                    }}
                  />
                </span>
                <span className="first-question-ends">
                  {byHand}
                  <button
                    type="button"
                    className={`think-send${canSend && !busy ? " ready" : ""}`}
                    aria-label="Map it"
                    title="Map it (Enter)"
                    disabled={busy || !canSend}
                    onClick={send}
                  >
                    ↑
                  </button>
                </span>
              </div>
            </div>
            {tries ? (
              <div className="first-question-try">
                <button
                  type="button"
                  className="template-try"
                  disabled={busy}
                  onClick={() => {
                    const e = exampleAt(tried.current++);
                    if (!e) return;
                    // A whole request on its template's opening line: ready to send, or to edit first.
                    setChosen({ t: e.t, over: false });
                    setText(e.text);
                    requestAnimationFrame(() => {
                      box.current?.focus();
                      box.current?.setSelectionRange(e.text.length, e.text.length);
                    });
                  }}
                >
                  Try an example
                </button>
              </div>
            ) : null}
            <NewTabSteps />
            <TemplateChips
              builtIn={ALL_TEMPLATES}
              team={teamTemplates}
              chosen={template?.id ?? null}
              typed={text}
              disabled={busy}
              onBlank={() => {
                // Back to no template: its opening line goes, the person's own words stay.
                if (chosen && !chosen.over && text.startsWith(chosen.t.begins))
                  setText(text.slice(chosen.t.begins.length));
                setChosen(null);
                requestAnimationFrame(() => box.current?.focus());
              }}
              onChoose={(t) => {
                // Words of the person's own stay; only an empty box (or another
                // template's opening line) takes this one's.
                const over = sendable(text, templates);
                const next = over ? text : t.begins;
                setChosen({ t, over });
                if (!over) setText(next);
                requestAnimationFrame(() => {
                  box.current?.focus();
                  box.current?.setSelectionRange(next.length, next.length);
                });
              }}
            />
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
