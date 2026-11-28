import { PERSON_ICONS, type PersonIcon } from "@anur/core";
import { useState } from "react";
import { ICON_LOOK, IconMark, ownerOf, personKey, type Person } from "../layout/marks.tsx";

type Row = { kind: "person"; person: Person } | { kind: "add"; name: string } | { kind: "none" };

/**
 * A box's owner picker (owners mock): type to find someone, ↑↓ and ↵ to pick,
 * as assigning works in Linear or Slack. People owning boxes on this map come
 * first. A name nobody has is offered to add, with an icon to pick.
 */
export function OwnerPicker({
  now,
  people,
  onMap,
  onPick,
  onAdd,
  onClose,
}: {
  now: string | undefined;
  people: readonly Person[];
  onMap: readonly string[];
  onPick: (key: string | null) => void;
  onAdd: (name: string, icon: PersonIcon) => void;
  onClose: () => void;
}) {
  const ordered = [
    ...onMap.map((k) => ownerOf(k, people)),
    ...people.filter((p) => !onMap.includes(personKey(p))),
  ];
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const [adding, setAdding] = useState<string | null>(null);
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
          >
            <IconMark icon={row.person.icon} />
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
        <IconMark icon={icon} />
        <input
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
      <div className="map-owner-icons" role="radiogroup" aria-label="Their icon">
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
            <IconMark icon={i} />
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Changing the icon of someone already in the list (owners): the Style tab
 * opens it on a right-click of their person. A click on an icon keeps it;
 * Escape leaves theirs as it was. Icons other people have are dimmed.
 */
export function ChangeIcon({
  name,
  icon: now,
  taken,
  onPick,
  onCancel,
}: {
  name: string;
  icon: PersonIcon;
  taken: ReadonlySet<PersonIcon>;
  onPick: (icon: PersonIcon) => void;
  onCancel: () => void;
}) {
  return (
    <div
      className="map-owner-add"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onCancel();
      }}
    >
      <h4>{name}’s icon</h4>
      <div className="map-owner-icons" role="radiogroup" aria-label={`${name}’s icon`}>
        {PERSON_ICONS.map((i) => (
          <button
            key={i}
            type="button"
            role="radio"
            aria-checked={now === i}
            aria-label={ICON_LOOK[i].label}
            title={ICON_LOOK[i].label}
            className={taken.has(i) && i !== now ? "taken" : ""}
            autoFocus={now === i}
            onClick={(e) => {
              e.stopPropagation();
              if (i === now) onCancel();
              else onPick(i);
            }}
          >
            <IconMark icon={i} />
          </button>
        ))}
      </div>
    </div>
  );
}
