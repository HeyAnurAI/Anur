import { SECTION_COLORS, type PersonIcon } from "@anur/core";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { tintStyle } from "../layout/box-tint.ts";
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
  MAP_CANVASES,
  saveMapBackground,
  saveMapCanvas,
  useMapBackground,
  useMapCanvas,
  type MapCanvas,
} from "./map-background-pref.ts";
import { saveMapStyle, useMapStyle } from "./map-style-pref.ts";

type Patch = { [K in keyof Marks]?: Marks[K] | null };

/** What is open above the map's tools: one mark's choices, or the map's Look. */
export type StyleOpen = "owner" | "status" | "priority" | "color" | "due" | "look";
type Item = Exclude<StyleOpen, "look">;

const NAME: Record<Item, string> = {
  owner: "Person",
  status: "Status",
  priority: "Priority",
  color: "Color",
  due: "Due",
};

/** Each canvas as its swatch shows it, light and dark: Excalidraw's own colors. */
const CANVAS_LOOK: Record<MapCanvas, { name: string; color: string }> = {
  paper: { name: "Paper", color: "light-dark(#faf9f6, #1b1916)" },
  white: { name: "White", color: "light-dark(#ffffff, #121212)" },
  gray: { name: "Gray", color: "light-dark(#f8f9fa, #161718)" },
  blue: { name: "Blue", color: "light-dark(#f5faff, #13171c)" },
  yellow: { name: "Yellow", color: "light-dark(#fffce8, #181605)" },
};

/**
 * The map's own look, under every box's style: its canvas color, as Excalidraw
 * offers them, dots that move with it, on or off, and boxes and lines drawn
 * clean or by hand. Kept on this computer. Opens from Look, beside Fit and Tidy.
 */
function MapLook() {
  const bg = useMapBackground();
  const canvas = useMapCanvas();
  const drawn = useMapStyle();
  return (
    <>
      <h3>Canvas</h3>
      <div className="style-row swatches" role="group" aria-label="Canvas">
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
        <span className="style-divider" aria-hidden="true" />
        <button
          type="button"
          className="style-choice"
          aria-pressed={bg === "dots"}
          aria-label="Dots"
          data-tip="Dots"
          onClick={() => {
            saveMapBackground(window.localStorage, bg === "dots" ? "none" : "dots");
          }}
        >
          <span className="style-swatch dots" />
        </button>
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

/**
 * Style, on the map: while a box is picked, a bar above the map's tools names
 * its marks (Person, Status, Priority, Color, and Due on a task), and a click on
 * one opens its choices above the bar, for the picked box or every box picked
 * together. The choices stay open from box to box. The map's Look opens in the
 * same place. A bar on the box itself would cover the box above or below it.
 */
export function MapStyle({
  open,
  onOpen,
  marks,
  people,
  onSet,
  onAdd,
  onEdit,
  onDone,
}: {
  open: StyleOpen | null;
  onOpen: (open: StyleOpen | null) => void;
  /** Each picked box's marks; none when nothing that takes marks is picked. */
  marks: readonly Marks[];
  people: readonly Person[];
  onSet: (patch: Patch) => void;
  onAdd: (name: string, icon: PersonIcon) => void;
  /** A new name and icon for the person keyed `key`. */
  onEdit: (key: string, name: string, icon: PersonIcon) => void;
  /** A click here is done: the map takes the keys again. */
  onDone: () => void;
}) {
  const [adding, setAdding] = useState(false);
  /** The person being edited, by key. */
  const [editing, setEditing] = useState<string | null>(null);
  const edited = editing === null ? undefined : people.find((p) => personKey(p) === editing);
  // Only tasks take a date: Due shows when every picked box has a status (decided 2026-12-06).
  const items: readonly Item[] = !marks.length
    ? []
    : marks.every((m) => m.status)
      ? ["owner", "status", "priority", "color", "due"]
      : ["owner", "status", "priority", "color"];
  const shown = open === "look" ? open : open !== null && items.includes(open) ? open : null;
  // Choices close with their bar: nothing is left open for the next box picked.
  useEffect(() => {
    if (open !== null && shown === null) onOpen(null);
  }, [open, shown, onOpen]);
  // Look is a menu: a press anywhere else shuts it.
  useEffect(() => {
    if (shown !== "look") return;
    const away = (e: PointerEvent) => {
      if (!(e.target as HTMLElement | null)?.closest(".map-style, .map-look-button")) onOpen(null);
    };
    document.addEventListener("pointerdown", away, true);
    return () => {
      document.removeEventListener("pointerdown", away, true);
    };
  }, [shown, onOpen]);
  if (!items.length && shown === null) return null;

  /** The value every picked box shares for a mark, if they share one. */
  const shared = <K extends keyof Marks>(k: K): Marks[K] | undefined => {
    const first = marks[0]?.[k];
    return marks.every((m) => m[k] === first) ? first : undefined;
  };
  const set = (patch: Patch) => {
    onSet(patch);
    onDone();
  };
  const choice = <K extends keyof Marks>(
    k: K,
    value: NonNullable<Marks[K]>,
    label: string,
    icon: ReactNode,
    onContextMenu?: () => void,
  ) => {
    const on = shared(k) === value;
    return (
      <button
        key={value}
        type="button"
        className="style-choice"
        aria-pressed={on}
        aria-label={label}
        // Its name on hover, drawn by styles/map-marks.css: a title shows no tooltip in the Mac app.
        data-tip={label}
        onClick={() => {
          set({ [k]: on ? null : value });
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
      </button>
    );
  };
  const taken = new Set(people.map((p) => p.icon));
  const rows: Record<StyleOpen, () => ReactNode> = {
    look: () => <MapLook />,
    owner: () => (
      <>
        <div className="style-row">
          {people.map((p) =>
            choice("owner", personKey(p), p.name, <IconMark icon={p.icon} title={p.name} />, () => {
              personMenu(() => {
                setAdding(false);
                setEditing(personKey(p));
              });
            }),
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
            taken={taken}
            onAdd={(name, icon) => {
              onAdd(name, icon);
              setAdding(false);
              onDone();
            }}
            onCancel={() => {
              setAdding(false);
              onDone();
            }}
          />
        ) : null}
        {edited ? (
          <EditPerson
            key={editing}
            name={edited.name}
            icon={edited.icon}
            taken={taken}
            onSave={(name, icon) => {
              onEdit(personKey(edited), name, icon);
              setEditing(null);
              onDone();
            }}
            onCancel={() => {
              setEditing(null);
              onDone();
            }}
          />
        ) : null}
      </>
    ),
    status: () => (
      <div className="style-row">
        {STATUSES.map((st) => choice("status", st.id, st.label, <StatusIcon status={st.id} />))}
      </div>
    ),
    priority: () => (
      <div className="style-row">
        {PRIORITIES.map((p) => choice("priority", p.id, p.label, <PriorityMark priority={p.id} />))}
      </div>
    ),
    // White, the box's own, first; a color's fill as the box will show it.
    color: () => (
      <div className="style-row swatches">
        <button
          type="button"
          className="style-choice"
          aria-pressed={marks.every((m) => !m.color)}
          aria-label="White"
          data-tip="White"
          onClick={() => {
            set({ color: null });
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
      </div>
    ),
    due: () => (
      <div className="style-row">
        {quickDays().map((q) => (
          <button
            key={q.label}
            type="button"
            className="style-choice labelled"
            aria-pressed={shared("due") === q.day}
            onClick={() => {
              set({ due: shared("due") === q.day ? null : q.day });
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
    ),
  };
  return (
    // On the map but not of it: a press here never picks or moves a box, and a
    // key typed in one of its fields is that field's own.
    <div
      className="map-style"
      // Escape here shuts its choices: its buttons keep the keys (MapView, keysBackToMap).
      data-own-keys=""
      onPointerDown={(e) => {
        e.stopPropagation();
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onOpen(null);
          onDone();
        } else if (e.target instanceof HTMLInputElement) e.stopPropagation();
      }}
    >
      {shown ? (
        <div
          className="map-style-pop"
          role="group"
          aria-label={shown === "look" ? "Look" : NAME[shown]}
        >
          {rows[shown]()}
        </div>
      ) : null}
      {items.length ? (
        <div className="map-tools map-style-bar" role="toolbar" aria-label="Style">
          {items.map((k) => (
            <button
              key={k}
              type="button"
              className={`map-tool${shown === k ? " on" : ""}`}
              aria-expanded={shown === k}
              onClick={() => {
                setAdding(false);
                setEditing(null);
                onOpen(shown === k ? null : k);
                onDone();
              }}
            >
              {NAME[k]}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
