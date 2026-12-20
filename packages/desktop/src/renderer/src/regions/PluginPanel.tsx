import { useEffect, useState } from "react";
import type {
  PluginPanelPiece,
  PluginPanelView,
  SessionOption,
} from "../../../shared/ipc-contract.ts";
import { anur } from "../bridge.ts";
import { openVoiceSettings, useVoiceOffer } from "../layout/voice-offer.ts";
import { Switch } from "./Switch.tsx";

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
 * Which of the agent's models answers the plugin's questions: the same list a
 * chat's picker reads (`agent:options`), for the agent a new chat would run on.
 * An agent with no models to choose from shows nothing.
 */
function Model({
  plugin,
  piece,
}: {
  plugin: string;
  piece: Extract<PluginPanelPiece, { type: "model" }>;
}) {
  const [option, setOption] = useState<SessionOption | null>(null);
  useEffect(() => {
    let current = true;
    let agent: string | null = null;
    const take = (options: readonly SessionOption[]) => {
      if (current) setOption(options.find((o) => o.id === "model") ?? null);
    };
    void anur
      .call("settings:get", {})
      .then((s) => {
        agent = s.defaultAgent;
        return anur.call("agent:options", { agent: s.defaultAgent });
      })
      .then((r) => {
        take(r.options);
      })
      .catch(() => undefined);
    // Its models are read again once a run: the list follows.
    const off = anur.on("agent:options", (e) => {
      if (e.agent === agent) take(e.options);
    });
    return () => {
      current = false;
      off();
    };
  }, []);
  if (!option || option.choices.length <= 1) return null;
  // A pick the agent no longer offers falls back to its own.
  const value = option.choices.some((c) => c.value === piece.value) ? piece.value : option.current;
  return (
    <div>
      <div className="plugin-side-label">Model</div>
      <select
        className="settings-select"
        aria-label="Model"
        value={value}
        onChange={(e) => {
          void anur.call("plugin:set-setting", {
            id: plugin,
            key: piece.key,
            value: e.target.value,
          });
        }}
      >
        {option.choices.map((c) => (
          <option key={c.value} value={c.value}>
            {c.name}
          </option>
        ))}
      </select>
    </div>
  );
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
                <div key={i} className="plugin-side-text">
                  {piece.label ? <div className="plugin-side-label">{piece.label}</div> : null}
                  <div className={piece.label ? "plugin-side-value" : undefined}>{piece.value}</div>
                </div>
              );
            case "setting":
              return (
                <Setting key={`${String(i)}:${piece.key}`} plugin={panel.plugin} piece={piece} />
              );
            case "model":
              return (
                <Model key={`${String(i)}:${piece.key}`} plugin={panel.plugin} piece={piece} />
              );
            case "buttons":
              return (
                <div key={i} className="plugin-side-buttons">
                  {piece.buttons.map((b) => (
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
                  ))}
                </div>
              );
            case "steps":
              return (
                <div key={i} className="plugin-side-steps">
                  <ol>
                    {piece.steps.map((s, n) => (
                      <li
                        key={n}
                        className={s.state}
                        aria-current={s.state === "now" ? "step" : undefined}
                      >
                        <span className="plugin-side-step-mark" aria-hidden="true">
                          {s.state === "done" ? "✓" : ""}
                        </span>
                        <span className="truncate">{s.label}</span>
                        {s.detail ? <span className="quiet">{s.detail}</span> : null}
                      </li>
                    ))}
                  </ol>
                  {piece.progress !== undefined ? (
                    <progress className="plugin-side-progress" value={piece.progress} max={1} />
                  ) : null}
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
