import { Fragment, useEffect, useRef, useState } from "react";
import { readAgentPick } from "@anur/core";
import { AGENT_IDS, type AgentId } from "../../../shared/agents.ts";
import type { PluginPanelPiece, PluginPanelView } from "../../../shared/ipc-contract.ts";
import { anur } from "../bridge.ts";
import { AgentChoices, useAgentChoices, useAgentsReady, type Lay } from "./AgentChoices.tsx";
import { keptFor, withKept } from "./agent-picks-pref.ts";
import { openVoiceSettings, useVoiceOffer } from "../layout/voice-offer.ts";
import { Switch } from "./Switch.tsx";
import { TrashIcon } from "./Icons.tsx";
import { StatusIcon } from "../layout/marks.tsx";
import { Working } from "./AgentReply.tsx";

/**
 * A plugin's panel on the left (Mock - Plugin Panel on the Left, B): its icon
 * on the ribbon, and its pieces where the files were. The plugin says what each
 * piece is; everything here is drawn by Anur.
 */

/** Every panel of the plugins on for this window's folder, kept current, by name. */
export function usePluginPanels(folder: string | null): PluginPanelView[] {
  const [items, setItems] = useState<Map<string, PluginPanelView>>(new Map());
  useEffect(() => {
    setItems(new Map());
    if (!folder) return;
    let current = true;
    void anur.call("plugin:panels", {}).then((r) => {
      // What came live while this was asked is newer.
      if (current)
        setItems((now) => new Map([...r.items.map((p) => [p.plugin, p] as const), ...now]));
    });
    const off = anur.on("plugin:panel", ({ plugin, panel }) => {
      setItems((was) => {
        const next = new Map(was);
        if (panel) next.set(plugin, panel);
        else next.delete(plugin);
        return next;
      });
    });
    return () => {
      current = false;
      off();
    };
  }, [folder]);
  return [...items.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** A panel's ribbon icon, from Anur's own set by name; any other name draws the plain one. */
export function PanelIcon({ name }: { name: string }) {
  return (
    <svg
      className="icon"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {name === "video" ? (
        <>
          <rect x="1.75" y="3.25" width="12.5" height="9.5" rx="1.75" />
          <path d="M6.75 6v4l3.5-2z" fill="currentColor" stroke="none" />
        </>
      ) : (
        <>
          <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="1.75" />
          <path d="M6 2.75v10.5" />
        </>
      )}
    </svg>
  );
}

/** The bytes of a file the panel shows, as an address the page can play; null until read. */
function useMedia(plugin: string, file: string): { url: string | null; error: string | null } {
  const [got, setGot] = useState<{ url: string | null; error: string | null }>({
    url: null,
    error: null,
  });
  useEffect(() => {
    let current = true;
    let made: string | null = null;
    setGot({ url: null, error: null });
    void anur.call("plugin:media", { id: plugin, file }).then((r) => {
      if (!current) return;
      if (r.kind === "none") {
        setGot({ url: null, error: r.reason });
        return;
      }
      const bytes = Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0));
      made = URL.createObjectURL(new Blob([bytes], { type: r.type }));
      setGot({ url: made, error: null });
    });
    return () => {
      current = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [plugin, file]);
  return got;
}

function Media({
  plugin,
  piece,
}: {
  plugin: string;
  piece: Extract<PluginPanelPiece, { type: "media" }>;
}) {
  const { url, error } = useMedia(plugin, piece.file);
  if (error) return <p className="quiet">{error}</p>;
  if (!url) return <div className="plugin-side-media waiting" aria-label="Loading" />;
  return piece.kind === "video" ? (
    <video className="plugin-side-media" src={url} controls aria-label={piece.label} />
  ) : piece.kind === "audio" ? (
    <audio className="plugin-side-audio" src={url} controls aria-label={piece.label} />
  ) : (
    <img className="plugin-side-media" src={url} alt={piece.label ?? ""} />
  );
}

/** A few short choices sit side by side; more, or longer ones, go in a menu. */
const sideBySide = (choices: readonly { label: string }[]) =>
  choices.length <= 4 && choices.every((c) => c.label.length <= 8);

function Setting({
  plugin,
  piece,
}: {
  plugin: string;
  piece: Extract<PluginPanelPiece, { type: "setting" }>;
}) {
  const set = (value: string | boolean) => {
    void anur.call("plugin:set-setting", { id: plugin, key: piece.key, value });
  };
  // Typed text is kept here until the field is left, as in Settings.
  const [typed, setTyped] = useState<string | null>(null);
  const voice = useVoiceOffer().ready;
  // Needs voice, and it isn't on: drawn off, and a press opens Settings → Voice, as the map's voice button does.
  if (piece.needs === "voice" && voice !== "ready")
    return (
      <div
        className="plugin-side-toggle needs"
        title={
          voice === "getting"
            ? "Voice mode is still downloading: see Settings"
            : "Voice mode is off: turn it on in Settings"
        }
      >
        <span>{piece.label}</span>
        <Switch
          on={false}
          label={`${piece.label}: turn on voice mode`}
          onChange={openVoiceSettings}
        />
      </div>
    );
  if (piece.kind === "toggle")
    return (
      <div className="plugin-side-toggle">
        <span>{piece.label}</span>
        <Switch on={piece.value === true} label={piece.label} onChange={set} />
      </div>
    );
  const choices = piece.choices ?? [];
  return (
    <div>
      <div className="plugin-side-label">{piece.label}</div>
      {piece.kind === "text" && piece.multiline ? (
        <textarea
          className="settings-input plugin-side-lines"
          aria-label={piece.label}
          rows={3}
          value={typed ?? String(piece.value)}
          onChange={(e) => {
            setTyped(e.target.value);
          }}
          onBlur={() => {
            if (typed !== null) set(typed);
            setTyped(null);
          }}
        />
      ) : piece.kind === "text" ? (
        <input
          autoComplete="off"
          className="settings-input"
          aria-label={piece.label}
          value={typed ?? String(piece.value)}
          onChange={(e) => {
            setTyped(e.target.value);
          }}
          onBlur={() => {
            if (typed !== null) set(typed);
            setTyped(null);
          }}
        />
      ) : sideBySide(choices) ? (
        <div className="segmented" role="radiogroup" aria-label={piece.label}>
          {choices.map((c) => (
            <button
              key={c.value}
              type="button"
              role="radio"
              aria-checked={piece.value === c.value}
              className="segmented-option"
              onClick={() => {
                set(c.value);
              }}
            >
              {c.label}
            </button>
          ))}
        </div>
      ) : (
        <select
          className="settings-select"
          aria-label={piece.label}
          value={String(piece.value)}
          onChange={(e) => {
            set(e.target.value);
          }}
        >
          {choices.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

/**
 * Who answers the plugin's questions: the agent and its model, effort and the
 * rest, in the picker a new chat uses (`AgentChoices`). What's picked is the
 * plugin's own, kept as its setting: it never moves the chats' picks.
 */
function Agent({
  plugin,
  piece,
}: {
  plugin: string;
  piece: Extract<PluginPanelPiece, { type: "agent" }>;
}) {
  const { agents, first } = useAgentsReady();
  const saved = readAgentPick(piece.value);
  const savedNow = useRef(saved);
  savedNow.current = saved;
  // The agent switched to here, until the panel says it kept it.
  const [mine, setMine] = useState<AgentId | null>(null);
  const kept = agents.find((a) => a === saved?.agent) ?? null;
  const agent = mine ?? kept ?? first;
  // The plugin's picks for this agent where it has some; else as a new chat would start. Picks
  // kept with no agent are the plugin's own starting ones, laid over any agent's.
  const lay: Lay = (options, a) => {
    const s = savedNow.current;
    const picks = Object.fromEntries((s?.picks ?? []).map((p) => [p.id, p.value]));
    if (s?.agent === a) return withKept(options, picks);
    return s && s.agent === undefined ? withKept(keptFor(options, a), picks) : keptFor(options, a);
  };
  const [options, setOptions] = useAgentChoices(agent, lay);
  // A mode is how a chat asks before it acts: a question with no tools has none to pick.
  const shown = options.filter((o) => o.id !== "mode");
  const touched = useRef(false);
  const value =
    agent && shown.length > 0
      ? JSON.stringify({ agent, picks: shown.map((o) => ({ id: o.id, value: o.current })) })
      : null;
  useEffect(() => {
    // Kept once the person picks, never just for having looked.
    if (!touched.current || value === null || value === piece.value) return;
    void anur.call("plugin:set-setting", { id: plugin, key: piece.key, value });
  }, [plugin, piece.key, piece.value, value]);
  if (!agent) return null;
  return (
    <div className="plugin-side-toggle">
      <span>Model</span>
      <span className="think-pickers plugin-side-picks">
        <AgentChoices
          agent={agent}
          agents={agents}
          options={shown}
          lone
          up={false}
          keeper={{
            keep: () => {
              touched.current = true;
            },
            lay,
          }}
          onAgent={(next) => {
            touched.current = true;
            setMine(next);
          }}
          setOptions={setOptions}
        />
      </span>
    </div>
  );
}

/** The agent at work where a plugin puts it, as a chat shows it. */
function AgentAtWork({ w }: { w: { agent: string; since: number; doing?: string | undefined } }) {
  const agent = (AGENT_IDS as readonly string[]).includes(w.agent) ? (w.agent as AgentId) : null;
  return <Working agent={agent} since={w.since} doing={w.doing ?? null} />;
}

/** One plugin's panel, in the files' place. */
export function PluginPanel({ panel }: { panel: PluginPanelView }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    setNote(null);
  }, [panel.plugin]);
  const run = (action: string, arg?: string) => {
    setBusy(true);
    setNote(null);
    void anur
      .call("plugin:action", { id: panel.plugin, action, ...(arg === undefined ? {} : { arg }) })
      .then((r) => {
        setNote(r.message);
      })
      .finally(() => {
        setBusy(false);
      });
  };
  return (
    <aside className="left-sidebar plugin-side" aria-label={panel.name}>
      <div className="sidebar-head">
        <span className="sidebar-title truncate">{panel.name}</span>
        <span className="quiet">plugin</span>
      </div>
      <div className="plugin-side-pieces">
        {panel.pieces.map((piece, i) => {
          switch (piece.type) {
            case "text":
              return (
                <div
                  key={i}
                  className={piece.quiet ? "plugin-side-text quiet" : "plugin-side-text"}
                >
                  {piece.label ? <div className="plugin-side-label">{piece.label}</div> : null}
                  <div className={piece.label ? "plugin-side-value" : undefined}>{piece.value}</div>
                </div>
              );
            case "setting":
              return (
                <Setting key={`${String(i)}:${piece.key}`} plugin={panel.plugin} piece={piece} />
              );
            case "agent":
              return (
                <Agent key={`${String(i)}:${piece.key}`} plugin={panel.plugin} piece={piece} />
              );
            case "buttons":
              return (
                <div key={i} className="plugin-side-buttons">
                  {piece.buttons.map((b) =>
                    b.icon === "trash" ? (
                      <button
                        key={b.action}
                        type="button"
                        className="think-icon danger plugin-side-icon"
                        aria-label={b.label}
                        title={b.label}
                        disabled={busy}
                        onClick={() => {
                          run(b.action);
                        }}
                      >
                        <TrashIcon />
                      </button>
                    ) : (
                      <button
                        key={b.action}
                        type="button"
                        className={b.primary ? "think-button primary" : "think-button"}
                        disabled={busy}
                        onClick={() => {
                          run(b.action);
                        }}
                      >
                        {b.label}
                      </button>
                    ),
                  )}
                  {piece.note ? (
                    <span className="plugin-side-buttons-note">{piece.note}</span>
                  ) : null}
                </div>
              );
            case "steps":
              return (
                <div key={i} className="plugin-side-steps">
                  <ol>
                    {piece.steps.map((s, n) => (
                      <Fragment key={n}>
                        <li
                          className={s.state}
                          aria-current={s.state === "now" ? "step" : undefined}
                        >
                          {/* The map's own marks: a step done reads as a task done. */}
                          <StatusIcon
                            status={
                              s.state === "done"
                                ? "done"
                                : s.state === "now"
                                  ? "in_progress"
                                  : "pending"
                            }
                          />
                          <span className="truncate">{s.label}</span>
                          {s.detail ? <span className="quiet">{s.detail}</span> : null}
                        </li>
                        {s.working ? (
                          <li className="plugin-side-working">
                            <AgentAtWork w={s.working} />
                          </li>
                        ) : null}
                      </Fragment>
                    ))}
                  </ol>
                  {piece.progress !== undefined ? (
                    <progress className="plugin-side-progress" value={piece.progress} max={1} />
                  ) : null}
                </div>
              );
            case "working":
              return (
                <div key={i} className="plugin-side-working">
                  <AgentAtWork w={piece} />
                </div>
              );
            case "media":
              return (
                <Media key={`${String(i)}:${piece.file}`} plugin={panel.plugin} piece={piece} />
              );
            case "list":
              return (
                <div key={i} className="plugin-side-list">
                  {piece.title ? <div className="plugin-side-list-title">{piece.title}</div> : null}
                  <ul>
                    {piece.rows.map((r) => (
                      <li key={r.id}>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            run(piece.action, r.id);
                          }}
                        >
                          <span className="truncate">{r.label}</span>
                          {r.detail ? <span className="quiet">{r.detail}</span> : null}
                        </button>
                        {piece.remove ? (
                          <button
                            type="button"
                            className="think-icon danger plugin-side-remove"
                            aria-label={`${piece.remove.label}: ${r.label}`}
                            title={piece.remove.label}
                            disabled={busy}
                            onClick={() => {
                              if (piece.remove) run(piece.remove.action, r.id);
                            }}
                          >
                            <TrashIcon />
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              );
          }
        })}
        {note ? <p className="plugin-side-note">{note}</p> : null}
      </div>
    </aside>
  );
}
