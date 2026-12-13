import { PERSON_ICONS, type PersonIcon } from "@anur/core";
import { useState } from "react";
import { anur } from "../bridge.ts";
import { ICON_LOOK, IconMark, ownerOf, personKey, type Person } from "../layout/marks.tsx";

type Row = { kind: "person"; person: Person } | { kind: "add"; name: string } | { kind: "none" };

/** A person's right-click menu (owners): Edit… opens their name and icon. */
export function personMenu(onEdit: () => void): void {
  void anur.call("menu:popup", { items: [{ id: "edit", label: "Edit…" }] }).then(({ id }) => {
    if (id === "edit") onEdit();
  });
}

/**
 * A box's owner picker (owners mock): type to find someone, ↑↓ and ↵ to pick,
 * as assigning works in Linear or Slack. People owning boxes on this map come
 * first. A name nobody has is offered to add, with an icon to pick. A
 * right-click on someone opens their menu, whose Edit… changes their name and icon.
 */
export function OwnerPicker({
  now,
  people,
  onMap,
  onPick,
  onAdd,
  onEdit,
  onClose,
}: {
  now: string | undefined;
  people: readonly Person[];
  onMap: readonly string[];
  onPick: (key: string | null) => void;
  onAdd: (name: string, icon: PersonIcon) => void;
  /** A new name and icon for the person keyed `key`. */
  onEdit: (key: string, name: string, icon: PersonIcon) => void;
  onClose: () => void;
}) {
  const ordered = [
    ...onMap.map((k) => ownerOf(k, people)),
    ...people.filter((p) => !onMap.includes(personKey(p))),
  ];
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const [adding, setAdding] = useState<string | null>(null);
  const [editing, setEditing] = useState<Person | null>(null);
  const taken = new Set(ordered.map((p) => p.icon));

  const q = query.trim().toLowerCase();
  const found = ordered.filter(
    (p) => !q || p.name.toLowerCase().includes(q) || p.handle?.toLowerCase().includes(q),
  );
  const exact = found.some((p) => p.name.toLowerCase() === q || p.handle?.toLowerCase() === q);
  const rows: Row[] = [
    ...found.map((person) => ({ kind: "person" as const, person })),
    ...(q && !exact ? [{ kind: "add" as const, name: query.trim() }] : []),
    ...(!q ? [{ kind: "add" as const, name: "" }, { kind: "none" as const }] : []),
  ];
  const lit = Math.min(at, rows.length - 1);

  const choose = (row: Row | undefined) => {
    if (!row) return;
    if (row.kind === "person") onPick(personKey(row.person));
    else if (row.kind === "none") onPick(null);
    else setAdding(row.name);
  };

  if (editing)
    return (
      <EditPerson
        name={editing.name}
        icon={editing.icon}
        taken={taken}
        onSave={(name, icon) => {
          onEdit(personKey(editing), name, icon);
          setEditing(null);
        }}
        onCancel={() => {
          setEditing(null);
        }}
      />
    );

  if (adding !== null)
    return (
      <AddPerson
        name={adding}
        taken={taken}
        onAdd={onAdd}
        onCancel={() => {
          setAdding(null);
        }}
      />
    );

  return (
    <>
      <input
        autoComplete="off"
        className="map-owner-search"
        autoFocus
        value={query}
        placeholder="Owner…"
        aria-label="Find someone"
        onChange={(e) => {
          setQuery(e.target.value);
          setAt(0);
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const n = rows.length;
            setAt((lit + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
          } else if (e.key === "Enter") {
            e.preventDefault();
            choose(rows[lit]);
          } else if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          } else if (
            (e.metaKey || e.ctrlKey) &&
            !e.shiftKey &&
            e.key.toLowerCase() === "a" &&
            !e.currentTarget.value
          ) {
            // ⌘A again closes it, as ⌘A opened it; with a name typed, it selects the name.
            e.preventDefault();
            onClose();
          }
        }}
      />
      {rows.map((row, i) =>
        row.kind === "person" ? (
          <button
            key={personKey(row.person)}
            type="button"
            role="menuitemradio"
            aria-checked={now === personKey(row.person)}
            className={i === lit ? "lit" : ""}
            onPointerEnter={() => {
              setAt(i);
            }}
            onClick={(e) => {
              e.stopPropagation();
              choose(row);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const { person } = row;
              personMenu(() => {
                setEditing(person);
              });
            }}
          >
            <IconMark icon={row.person.icon} name={row.person.name} />
            <span className="map-owner-name">{row.person.name}</span>
          </button>
        ) : row.kind === "add" ? (
          <button
            key="add"
            type="button"
            className={`map-owner-more${i === lit ? " lit" : ""}`}
            onPointerEnter={() => {
              setAt(i);
            }}
            onClick={(e) => {
              e.stopPropagation();
              choose(row);
            }}
          >
            <span className="map-owner-plus">+</span>
            {row.name ? `Add “${row.name}”` : "Add someone…"}
          </button>
        ) : (
          <button
            key="none"
            type="button"
            role="menuitemradio"
            aria-checked={!now}
            className={`map-owner-none${i === lit ? " lit" : ""}`}
            onPointerEnter={() => {
              setAt(i);
            }}
            onClick={(e) => {
              e.stopPropagation();
              choose(row);
            }}
          >
            No owner
          </button>
        ),
      )}
    </>
  );
}

/**
 * Adding someone by name, with an icon to pick (owners mock): the box's owner
 * picker and the Style tab's Person row both use it. Icons people already
 * have are dimmed, and the first free one is picked to start.
 */
export function AddPerson({
  name: start,
  taken,
  onAdd,
  onCancel,
}: {
  name: string;
  taken: ReadonlySet<PersonIcon>;
  onAdd: (name: string, icon: PersonIcon) => void;
  onCancel: () => void;
}) {
  const [adding, setAdding] = useState(start);
  const [icon, setIcon] = useState<PersonIcon>(
    () => PERSON_ICONS.find((i) => !taken.has(i)) ?? "fox",
  );
  return (
    <div className="map-owner-add">
      <h4>Add someone</h4>
      <div className="map-owner-add-row">
        <IconMark icon={icon} name={adding} />
        <input
          autoComplete="off"
          autoFocus
          value={adding}
          placeholder="Their name"
          aria-label="Their name"
          onChange={(e) => {
            setAdding(e.target.value);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter" && adding.trim()) onAdd(adding.trim(), icon);
            if (e.key === "Escape") onCancel();
          }}
        />
      </div>
      <div className="map-owner-icons" role="radiogroup" aria-label="Their colour">
        {PERSON_ICONS.map((i) => (
          <button
            key={i}
            type="button"
            role="radio"
            aria-checked={icon === i}
            aria-label={ICON_LOOK[i].label}
            title={ICON_LOOK[i].label}
            className={taken.has(i) ? "taken" : ""}
            onClick={(e) => {
              e.stopPropagation();
              setIcon(i);
            }}
          >
            <IconMark icon={i} name={adding} />
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Editing someone already in the list (owners): their name and colour. The
 * Style tab opens it from Edit… in a person's right-click menu. Enter or Save
 * keeps both; Escape or Cancel leaves them as they were. Colours other people
 * have are dimmed. The boxes they own stay theirs: an owner list keeps their
 * key, and only the name shown changes.
 */
export function EditPerson({
  name: was,
  icon: had,
  taken,
  onSave,
  onCancel,
}: {
  name: string;
  icon: PersonIcon;
  taken: ReadonlySet<PersonIcon>;
  onSave: (name: string, icon: PersonIcon) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(was);
  const [icon, setIcon] = useState(had);
  const save = () => {
    if (name.trim()) onSave(name.trim(), icon);
  };
  return (
    <div
      className="map-owner-add"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onCancel();
      }}
    >
      <h4>Edit person</h4>
      <div className="map-owner-add-row">
        <IconMark icon={icon} name={name} />
        <input
          autoComplete="off"
          autoFocus
          value={name}
          placeholder="Their name"
          aria-label="Their name"
          onChange={(e) => {
            setName(e.target.value);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") save();
            if (e.key === "Escape") onCancel();
          }}
        />
      </div>
      <div className="map-owner-icons" role="radiogroup" aria-label="Their colour">
        {PERSON_ICONS.map((i) => (
          <button
            key={i}
            type="button"
            role="radio"
            aria-checked={icon === i}
            aria-label={ICON_LOOK[i].label}
            title={ICON_LOOK[i].label}
            className={taken.has(i) && i !== had ? "taken" : ""}
            // The name keeps the caret, so Enter still saves after a colour is picked.
            onMouseDown={(e) => {
              e.preventDefault();
            }}
            onClick={(e) => {
              e.stopPropagation();
              setIcon(i);
            }}
          >
            <IconMark icon={i} name={name} />
          </button>
        ))}
      </div>
      <div className="person-edit-buttons">
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="save" disabled={!name.trim()} onClick={save}>
          Save
        </button>
      </div>
    </div>
  );
}
