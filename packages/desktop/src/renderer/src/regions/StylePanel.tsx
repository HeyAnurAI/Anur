import { SECTION_COLORS, type PersonIcon } from "@anur/core";
import { useState, type CSSProperties, type ReactNode } from "react";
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
import { saveMapBackground, useMapBackground } from "./map-background-pref.ts";

/**
 * The map's own background, under every box's style: dots that move with it, or
 * plain white. The same setting as Settings → Appearance, kept on this computer.
 */
function MapBackgroundRow() {
  const bg = useMapBackground();
  return (
    <>
      <h3>Map background</h3>
      <div className="style-row swatches" role="group" aria-label="Map background">
        {(["dots", "none"] as const).map((m) => (
          <button
            key={m}
            type="button"
            className="style-choice"
            aria-pressed={bg === m}
            aria-label={m === "dots" ? "Dots" : "White"}
            data-tip={m === "dots" ? "Dots" : "White"}
            onClick={() => {
              saveMapBackground(window.localStorage, m);
            }}
          >
            <span className={`style-swatch ${m === "dots" ? "dots" : "white"}`} />
          </button>
        ))}
      </div>
    </>
  );
}

type Patch = { [K in keyof Marks]?: Marks[K] | null };

/**
 * The right-hand panel's Style tab on the map, as Living Map's Design panel:
 * a person, a status, a priority, a color and a due date for the picked box, or for every
 * box picked together. A choice already on all of them shows pressed, and a
 * click on it takes it off. Person is the box's owner: the people the owner
 * picker lists, and Add someone by name with an icon, as there. A right-click
 * on a person opens their menu, as a right-click opens a thing's options on
 * the Mac; its Edit… changes their name and icon.
 */
export function StylePanel({
  names,
  marks,
  people,
  onSet,
  onAdd,
  onEdit,
}: {
  /** The picked boxes' names; none when nothing that takes marks is picked. */
  names: readonly string[];
  /** Each picked box's marks. */
  marks: readonly Marks[];
  people: readonly Person[];
  onSet: (patch: Patch) => void;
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
      <div className="style-panel">
        <p className="quiet">Pick a box on the map to style it.</p>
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
        // Its name on hover, drawn by app.css: a title shows no tooltip in the Mac app.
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
    <div className="style-panel">
      <p className="style-target" title={names.join(", ")}>
        {names.length === 1 ? names[0] : `${String(names.length)} boxes`}
      </p>
      <h3>Person</h3>
      <div className="style-row" role="group" aria-label="Person">
        {people.map((p) =>
          choice(
            "owner",
            personKey(p),
            p.name,
            <IconMark icon={p.icon} title={p.name} />,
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
      <h3>Status</h3>
      <div className="style-row" role="group" aria-label="Status">
        {STATUSES.map((st) => choice("status", st.id, st.label, <StatusIcon status={st.id} />))}
      </div>
      <h3>Priority</h3>
      <div className="style-row" role="group" aria-label="Priority">
        {PRIORITIES.map((p) => choice("priority", p.id, p.label, <PriorityMark priority={p.id} />))}
      </div>
      <h3>Color</h3>
      {/* White, the box's own, first; a color's fill as the box will show it. */}
      <div className="style-row swatches" role="group" aria-label="Color">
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
      </div>
      {/* Only tasks take a date: shown when every picked box has a status (decided 2026-12-06). */}
      {marks.every((m) => m.status) ? (
        <>
          <h3>Due</h3>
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
