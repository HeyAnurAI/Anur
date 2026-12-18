import { isHexColor, SECTION_COLORS, type HexColor, type PersonIcon } from "@anur/core";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { tintStyle } from "../layout/box-tint.ts";
import { MARK_KEYS } from "../layout/map-keys.ts";
import { keyLabel } from "../keys.ts";
import {
  IconMark,
  PRIORITIES,
  PriorityMark,
  quickDays,
  STATUSES,
  StatusIcon,
  personKey,
  type Marks,
  type Person,
} from "../layout/marks.tsx";
import { AddPerson, EditPerson, personMenu } from "./OwnerPicker.tsx";
import {
  canvasColor,
  MAP_CANVASES,
  MAP_PATTERNS,
  saveMapBackground,
  saveMapCanvas,
  useMapBackground,
  useMapCanvas,
} from "./map-background-pref.ts";
import { saveMapStyle, useMapStyle } from "./map-style-pref.ts";

type Patch = { [K in keyof Marks]?: Marks[K] | null };

const PATTERN_NAME = { dots: "Dots", grid: "Grid", lines: "Lines" } as const;

/** Each canvas as its swatch shows it, light and dark: Excalidraw's own colors. */
const CANVAS_LOOK: Record<(typeof MAP_CANVASES)[number], { name: string; color: string }> = {
  paper: { name: "Paper", color: "light-dark(#faf9f6, #1b1916)" },
  white: { name: "White", color: "light-dark(#ffffff, #121212)" },
  gray: { name: "Gray", color: "light-dark(#f8f9fa, #161718)" },
  blue: { name: "Blue", color: "light-dark(#f5faff, #13171c)" },
  yellow: { name: "Yellow", color: "light-dark(#fffce8, #181605)" },
};

/**
 * The map's own look, under every box's style, and here only (moved from
 * Settings, 2026-12-06): its canvas color, as Excalidraw offers them, dots that
 * move with it, on or off, and boxes and lines drawn clean or by hand. Kept on
 * this computer.
 */
function MapBackgroundRow() {
  const bg = useMapBackground();
  const canvas = useMapCanvas();
  const drawn = useMapStyle();
  return (
    <>
      <h3>Canvas</h3>
      <div className="style-row swatches wraps" role="group" aria-label="Canvas">
        {MAP_CANVASES.map((c) => (
          <button
            key={c}
            type="button"
            className="style-choice"
            aria-pressed={canvas === c}
            aria-label={CANVAS_LOOK[c].name}
            data-tip={CANVAS_LOOK[c].name}
            onClick={() => {
              saveMapCanvas(window.localStorage, c);
            }}
          >
            <span
              className="style-swatch"
              data-canvas={c}
              style={{ "--swatch": CANVAS_LOOK[c].color } as CSSProperties}
            />
          </button>
        ))}
        <CustomColor
          value={isHexColor(canvas) ? canvas : null}
          on={isHexColor(canvas)}
          recentKey="anur.map.recent-canvases"
          swatch={(c) => ({ "--fill": canvasColor(c) }) as CSSProperties}
          onTry={(c) => {
            if (c) saveMapCanvas(window.localStorage, c);
          }}
          onPick={(c) => {
            saveMapCanvas(window.localStorage, c);
          }}
        />
      </div>
      {/* The patterns, a row of their own under the colors. */}
      <div className="style-row swatches wraps" role="group" aria-label="Pattern">
        {MAP_PATTERNS.map((p) => (
          <button
            key={p}
            type="button"
            className="style-choice"
            aria-pressed={bg === p}
            aria-label={PATTERN_NAME[p]}
            data-tip={PATTERN_NAME[p]}
            onClick={() => {
              saveMapBackground(window.localStorage, bg === p ? "none" : p);
            }}
          >
            <span className={`style-swatch ${p}`} />
          </button>
        ))}
      </div>
      <h3>Drawn</h3>
      <div className="style-row" role="group" aria-label="Drawn">
        {(["clean", "hand"] as const).map((m) => (
          <button
            key={m}
            type="button"
            className="style-choice labelled"
            aria-pressed={drawn === m}
            onClick={() => {
              saveMapStyle(window.localStorage, m);
            }}
          >
            {m === "clean" ? "Clean" : "Hand-drawn"}
          </button>
        ))}
      </div>
    </>
  );
}

/** A mark's shortcut, in brackets after its name: where a person learns it (2026-12-08). */
function Key({ k }: { k: string }) {
  return <span className="style-key">({keyLabel(k)})</span>;
}

export function StylePanel({
  names,
  marks,
  people,
  onSet,
  onTryColor,
  onAdd,
  onEdit,
}: {
  /** The picked boxes' names; none when nothing that takes marks is picked. */
  names: readonly string[];
  /** Each picked box's marks. */
  marks: readonly Marks[];
  people: readonly Person[];
  onSet: (patch: Patch) => void;
  /** A color being tried in the picker (null: no longer): shown on the boxes, not yet written. */
  onTryColor: (color: HexColor | null) => void;
  onAdd: (name: string, icon: PersonIcon) => void;
  /** A new name and icon for the person keyed `key`. */
  onEdit: (key: string, name: string, icon: PersonIcon) => void;
}) {
  const [adding, setAdding] = useState(false);
  /** The person being edited, by key. */
  const [editing, setEditing] = useState<string | null>(null);
  const edited = editing === null ? undefined : people.find((p) => personKey(p) === editing);
  if (!names.length)
    return (
      <div className="style-panel" data-map-keys="">
        <p className="style-target">Pick a box on the map to style it.</p>
        <MapBackgroundRow />
      </div>
    );
  /** The value every picked box shares for a mark, if they share one. */
  const shared = <K extends keyof Marks>(k: K): Marks[K] | undefined => {
    const first = marks[0]?.[k];
    return marks.every((m) => m[k] === first) ? first : undefined;
  };
  const choice = <K extends keyof Marks>(
    k: K,
    value: NonNullable<Marks[K]>,
    label: string,
    icon: ReactNode,
    text?: string,
    onContextMenu?: () => void,
  ) => {
    const on = shared(k) === value;
    return (
      <button
        key={value}
        type="button"
        className={`style-choice${text ? " labelled" : ""}`}
        aria-pressed={on}
        aria-label={label}
        // Its name on hover, drawn by styles/map-marks.css: a title shows no tooltip in the Mac app.
        data-tip={text ? undefined : label}
        onClick={() => {
          onSet({ [k]: on ? null : value });
        }}
        onContextMenu={
          onContextMenu
            ? (e) => {
                e.preventDefault();
                onContextMenu();
              }
            : undefined
        }
      >
        {icon}
        {text ? <span>{text}</span> : null}
      </button>
    );
  };
  return (
    <div className="style-panel" data-map-keys="">
      <p className="style-target" title={names.join(", ")}>
        {names.length === 1 ? names[0] : `${String(names.length)} boxes`}
      </p>
      <h3>
        Person <Key k={MARK_KEYS.owner} />
      </h3>
      <div className="style-row" role="group" aria-label="Person">
        {people.map((p) =>
          choice(
            "owner",
            personKey(p),
            p.name,
            <IconMark icon={p.icon} name={p.name} title={p.name} />,
            undefined,
            () => {
              personMenu(() => {
                setAdding(false);
                setEditing(personKey(p));
              });
            },
          ),
        )}
        <button
          type="button"
          className="style-choice style-add"
          aria-pressed={adding}
          aria-label="Add someone"
          title="Add someone"
          onClick={() => {
            setEditing(null);
            setAdding((a) => !a);
          }}
        >
          +
        </button>
      </div>
      {adding ? (
        <AddPerson
          name=""
          taken={new Set(people.map((p) => p.icon))}
          onAdd={(name, icon) => {
            onAdd(name, icon);
            setAdding(false);
          }}
          onCancel={() => {
            setAdding(false);
          }}
        />
      ) : null}
      {edited ? (
        <EditPerson
          key={editing}
          name={edited.name}
          icon={edited.icon}
          taken={new Set(people.map((p) => p.icon))}
          onSave={(name, icon) => {
            onEdit(personKey(edited), name, icon);
            setEditing(null);
          }}
          onCancel={() => {
            setEditing(null);
          }}
        />
      ) : null}
      <h3>Plan</h3>
      {/* How a plan runs here (38.18); Ask me stops before a task, so it's for tasks only. */}
      <div className="style-row" role="group" aria-label="Plan">
        {(
          [
            ["together", "⇉", "Together", true],
            ["ask", "✋", "Ask me", marks.every((m) => !!m.status || m.ask === "on")],
          ] as const
        ).map(([k, sign, label, can]) => {
          const on = shared(k) === "on";
          return (
            <button
              key={k}
              type="button"
              className="style-choice labelled"
              aria-pressed={on}
              disabled={!can}
              onClick={() => {
                onSet({ [k]: on ? null : "on" });
              }}
            >
              <span aria-hidden="true">{sign}</span>
              <span>{label}</span>
            </button>
          );
        })}
      </div>
      <h3>
        Status <Key k={MARK_KEYS.status} />
      </h3>
      <div className="style-row" role="group" aria-label="Status">
        {STATUSES.map((st) => choice("status", st.id, st.label, <StatusIcon status={st.id} />))}
      </div>
      <h3>
        Priority <Key k={MARK_KEYS.priority} />
      </h3>
      <div className="style-row" role="group" aria-label="Priority">
        {PRIORITIES.map((p) => choice("priority", p.id, p.label, <PriorityMark priority={p.id} />))}
      </div>
      <h3>Color</h3>
      {/* White, the box's own, first; a color's fill as the box will show it. */}
      <div className="style-row swatches wraps" role="group" aria-label="Color">
        <button
          type="button"
          className="style-choice"
          aria-pressed={marks.every((m) => !m.color)}
          aria-label="White"
          data-tip="White"
          onClick={() => {
            onSet({ color: null });
          }}
        >
          <span className="style-swatch white" />
        </button>
        {SECTION_COLORS.map((c) =>
          choice(
            "color",
            c,
            `${c.charAt(0).toUpperCase()}${c.slice(1)}`,
            <span className="style-swatch" style={tintStyle(c) as CSSProperties} />,
          ),
        )}
        <CustomColor
          value={marks.map((m) => m.color).find(isHexColor) ?? null}
          on={marks.length > 0 && marks.every((m) => !!m.color && isHexColor(m.color))}
          recentKey={RECENT_KEY}
          swatch={(c) => tintStyle(c) as CSSProperties}
          onTry={onTryColor}
          onPick={(color) => {
            onSet({ color });
          }}
        />
      </div>
      {/* Only tasks take a date: shown when every picked box has a status (decided 2026-12-06). */}
      {marks.every((m) => m.status) ? (
        <>
          <h3>
            Due <Key k={MARK_KEYS.due} />
          </h3>
          <div className="style-row" role="group" aria-label="Due">
            {quickDays().map((q) => (
              <button
                key={q.label}
                type="button"
                className="style-choice labelled"
                aria-pressed={shared("due") === q.day}
                onClick={() => {
                  onSet({ due: shared("due") === q.day ? null : q.day });
                }}
              >
                {q.label}
              </button>
            ))}
            <input
              autoComplete="off"
              type="date"
              className="style-date"
              aria-label="Due date"
              value={shared("due") ?? ""}
              onChange={(e) => {
                onSet({ due: e.target.value || null });
              }}
            />
          </div>
        </>
      ) : null}
      <MapBackgroundRow />
    </div>
  );
}

const RECENT_KEY = "anur.map.recent-colors";
/** The last colors of the person's own, newest first: three, as drawing tools keep. */
function recentColors(key: string): HexColor[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(v) ? v.filter(isHexColor).slice(0, 3) : [];
  } catch {
    return [];
  }
}

/**
 * A color of the person's own: its swatch opens the system's picker. The color
 * shows as it is picked there, at every move (`onTry`), and is set once, when the
 * picker closes (`onPick`), so one ⌘Z takes it back. It then joins the last
 * three, kept as swatches of their own.
 */
function CustomColor({
  value,
  on,
  onTry,
  onPick,
  recentKey,
  swatch,
}: {
  value: HexColor | null;
  on: boolean;
  onTry: (c: HexColor | null) => void;
  onPick: (c: HexColor) => void;
  /** Where its last three are kept: boxes and the canvas each have their own. */
  recentKey: string;
  /** A color as its swatch shows it. */
  swatch: (c: HexColor) => CSSProperties;
}) {
  const [recent, setRecent] = useState(() => recentColors(recentKey));
  const input = useRef<HTMLInputElement>(null);
  const act = useRef({ onTry, onPick });
  act.current = { onTry, onPick };
  const keep = useRef((c: HexColor) => {
    setRecent((was) => {
      const next = [c, ...was.filter((r) => r !== c)].slice(0, 3);
      try {
        localStorage.setItem(recentKey, JSON.stringify(next));
      } catch {
        // A full or closed store: the color is still set.
      }
      return next;
    });
  });
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    // Whether a color was tried and not yet set.
    let trying = false;
    const moved = () => {
      const v = el.value.toLowerCase();
      if (!isHexColor(v)) return;
      trying = true;
      act.current.onTry(v);
    };
    // The picker closed, or the keys went elsewhere: what was tried is set, once.
    const closed = () => {
      if (!trying) return;
      trying = false;
      const v = el.value.toLowerCase();
      if (!isHexColor(v)) {
        act.current.onTry(null);
        return;
      }
      act.current.onPick(v);
      keep.current(v);
    };
    el.addEventListener("input", moved);
    el.addEventListener("change", closed);
    el.addEventListener("blur", closed);
    return () => {
      el.removeEventListener("input", moved);
      el.removeEventListener("change", closed);
      el.removeEventListener("blur", closed);
    };
  }, []);
  return (
    <>
      {recent.map((c) => (
        <button
          key={c}
          type="button"
          className="style-choice"
          aria-pressed={on && value === c}
          aria-label={`Recent color ${c}`}
          data-tip={c}
          onClick={() => {
            onPick(c);
          }}
        >
          <span className="style-swatch" style={swatch(c)} />
        </button>
      ))}
      <label className="style-choice style-custom" data-tip="Custom color">
        <span className="style-swatch any" />
        <input
          ref={input}
          type="color"
          aria-label="Custom color"
          defaultValue={value ?? "#4dabf7"}
        />
      </label>
    </>
  );
}
