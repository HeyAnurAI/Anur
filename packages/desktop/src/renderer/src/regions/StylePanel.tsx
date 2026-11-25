import type { PersonIcon } from "@anur/core";
import { useState, type ReactNode } from "react";
import {
  IconMark,
  PRIORITIES,
  PriorityMark,
  STATUSES,
  StatusIcon,
  personKey,
  type Marks,
  type Person,
} from "../layout/marks.tsx";
import { AddPerson } from "./OwnerPicker.tsx";

type Patch = { [K in keyof Marks]?: Marks[K] | null };

/**
 * The right-hand panel's Style tab on the map, as Living Map's Design panel:
 * a person, a status and a priority for the picked box, or for every
 * box picked together. A choice already on all of them shows pressed, and a
 * click on it takes it off. Person is the box's owner: the people the owner
 * picker lists, and Add someone by name with an icon, as there.
 */
export function StylePanel({
  names,
  marks,
  people,
  onSet,
  onAdd,
}: {
  /** The picked boxes' names; none when nothing that takes marks is picked. */
  names: readonly string[];
  /** Each picked box's marks. */
  marks: readonly Marks[];
  people: readonly Person[];
  onSet: (patch: Patch) => void;
  onAdd: (name: string, icon: PersonIcon) => void;
}) {
  const [adding, setAdding] = useState(false);
  if (!names.length)
    return (
      <div className="style-panel">
        <p className="quiet">Pick a box on the map to style it.</p>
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
  ) => {
    const on = shared(k) === value;
    return (
      <button
        key={value}
        type="button"
        className={`style-choice${text ? " labelled" : ""}`}
        aria-pressed={on}
        aria-label={label}
        title={label}
        onClick={() => {
          onSet({ [k]: on ? null : value });
        }}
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
          choice("owner", personKey(p), p.name, <IconMark icon={p.icon} title={p.name} />),
        )}
        <button
          type="button"
          className="style-choice style-add"
          aria-pressed={adding}
          aria-label="Add someone"
          title="Add someone"
          onClick={() => {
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
      <h3>Status</h3>
      <div className="style-row" role="group" aria-label="Status">
        {STATUSES.map((st) => choice("status", st.id, st.label, <StatusIcon status={st.id} />))}
      </div>
      <h3>Priority</h3>
      <div className="style-row" role="group" aria-label="Priority">
        {PRIORITIES.map((p) =>
          choice(
            "priority",
            p.id,
            `${p.label} priority`,
            <PriorityMark priority={p.id} />,
            p.label,
          ),
        )}
      </div>
    </div>
  );
}
