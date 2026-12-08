import {
  IconMark,
  PRIORITIES,
  PriorityMark,
  STATUSES,
  StatusIcon,
  personKey,
  type Person,
} from "../layout/marks.tsx";
import { NONE, NO_FILTER, filtering, toggled, type MapFilter } from "../layout/map-filter.ts";

/**
 * View, in the right panel beside the chat and Style: which tasks the map shows.
 * Pick priorities, people or statuses, several of each, and the boxes that don't
 * match fade; the map itself stays as it is. This person's view of this doc.
 */
export function ViewPanel({
  filter,
  people,
  shown,
  tasks,
  onChange,
}: {
  filter: MapFilter;
  people: readonly Person[];
  /** How many tasks match, of how many the map has. */
  shown: number;
  tasks: number;
  onChange: (next: MapFilter) => void;
}) {
  const pick = (
    mark: "priority" | "owner" | "status",
    value: string,
    label: string,
    icon: React.ReactNode,
    text?: string,
  ) => (
    <button
      key={value}
      type="button"
      className={`style-choice${text ? " labelled" : ""}`}
      aria-pressed={filter[mark].includes(value)}
      aria-label={label}
      data-tip={text ? undefined : label}
      onClick={() => {
        onChange(toggled(filter, mark, value));
      }}
    >
      {icon}
      {text ? <span>{text}</span> : null}
    </button>
  );
  return (
    <div className="style-panel view-panel" data-map-keys="">
      <p className="style-target">
        {filtering(filter)
          ? `Showing ${String(shown)} of ${String(tasks)} ${tasks === 1 ? "task" : "tasks"}`
          : "Pick what to show"}
      </p>
      <h3>Priority</h3>
      <div className="style-row" role="group" aria-label="Priority">
        {PRIORITIES.map((p) => pick("priority", p.id, p.label, <PriorityMark priority={p.id} />))}
        {pick("priority", NONE, "No priority", null, "None")}
      </div>
      <h3>Person</h3>
      <div className="style-row" role="group" aria-label="Person">
        {people.map((p) =>
          pick("owner", personKey(p), p.name, <IconMark icon={p.icon} title={p.name} />),
        )}
        {pick("owner", NONE, "No one", null, "No one")}
      </div>
      <h3>Status</h3>
      <div className="style-row" role="group" aria-label="Status">
        {STATUSES.map((st) => pick("status", st.id, st.label, <StatusIcon status={st.id} />))}
      </div>
      {filtering(filter) ? (
        <button
          type="button"
          className="style-choice labelled view-clear"
          onClick={() => {
            onChange(NO_FILTER);
          }}
        >
          Show everything
        </button>
      ) : null}
    </div>
  );
}
