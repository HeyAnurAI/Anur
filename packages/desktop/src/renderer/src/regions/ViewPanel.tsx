import type { ReactNode } from "react";
import {
  DueMark,
  IconMark,
  PRIORITIES,
  PriorityMark,
  STATUSES,
  StatusIcon,
  ownerOf,
  personKey,
  statusLabel,
  type Marks,
  type Person,
} from "../layout/marks.tsx";
import {
  NONE,
  NO_FILTER,
  byBranch,
  filtering,
  toggled,
  type MapFilter,
} from "../layout/map-filter.ts";

/** A task the filter shows: its box on the map, by ID, with what the box itself shows. */
export type TaskRow = {
  id: string;
  name: string;
  /** The first-level box it sits in; none for a task that is one. */
  branch: string;
  marks: Marks;
  /** The box is the one picked on the map. */
  picked: boolean;
  /** Its run's mark, as on the box: working, needs the person, done, failed. */
  run: ReactNode;
};

/**
 * View, in the right panel beside the chat and Style: which tasks the map shows.
 * Pick priorities, people or statuses, several of each, and the boxes that don't
 * match fade; the map itself stays as it is. This person's view of this doc.
 */
export function ViewPanel({
  filter,
  closedHidden,
  onClosedHidden,
  people,
  rows,
  tasks,
  onChange,
  onPick,
  onStatus,
  onMenu,
  onHover,
}: {
  filter: MapFilter;
  /** Done and cancelled boxes are off the map, not only faded. */
  closedHidden: boolean;
  onClosedHidden: (hide: boolean) => void;
  people: readonly Person[];
  /** The tasks that match, in the page's order: listed under the filters while one is on. */
  rows: readonly TaskRow[];
  /** How many tasks the map has. */
  tasks: number;
  onChange: (next: MapFilter) => void;
  /** A row clicked: its box is picked on the map, as a click on the box picks it. */
  onPick: (id: string, e: React.MouseEvent) => void;
  /** A row's status clicked: the box's own status list opens. */
  onStatus: (id: string) => void;
  /** A row right-clicked: the box's own menu. */
  onMenu: (id: string, e: React.MouseEvent) => void;
  /** The pointer on a row, or off the list (null): its box is marked on the map meanwhile. */
  onHover: (id: string | null) => void;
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
      // Hidden from the map, done and cancelled can't also be asked for.
      disabled={mark === "status" && closedHidden && (value === "done" || value === "cancelled")}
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
      {/* The filters stay at the top of the panel; a long list scrolls under them. */}
      <div className="view-filters">
        <p className="style-target">
          {filtering(filter)
            ? `Showing ${String(rows.length)} of ${String(tasks)} ${tasks === 1 ? "task" : "tasks"}`
            : rows.length
              ? `${String(rows.length)} open ${rows.length === 1 ? "task" : "tasks"}`
              : "Pick what to show"}
        </p>
        {/* What is on the map at all; the filters below pick what stands out among that. */}
        <h3>Done and cancelled</h3>
        <div className="style-row view-closed" role="group" aria-label="Done and cancelled">
          {(["Show", "Hide"] as const).map((say) => (
            <button
              key={say}
              type="button"
              className="style-choice labelled"
              aria-pressed={closedHidden === (say === "Hide")}
              onClick={() => {
                onClosedHidden(say === "Hide");
              }}
            >
              <span>{say}</span>
            </button>
          ))}
        </div>
        <h3>Priority</h3>
        <div className="style-row" role="group" aria-label="Priority">
          {PRIORITIES.map((p) => pick("priority", p.id, p.label, <PriorityMark priority={p.id} />))}
          {pick("priority", NONE, "No priority", null, "None")}
        </div>
        <h3>Person</h3>
        <div className="style-row" role="group" aria-label="Person">
          {people.map((p) =>
            pick(
              "owner",
              personKey(p),
              p.name,
              <IconMark icon={p.icon} name={p.name} title={p.name} />,
            ),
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
            Clear filters
          </button>
        ) : null}
      </div>
      {/* The tasks asked for, each its box on the map: a click picks the box, its status opens
          the box's status list, a right-click its menu. Nothing is kept here that the box doesn't hold. */}
      {rows.length ? (
        <div
          className="view-tasks"
          role="list"
          aria-label="Tasks shown"
          onMouseLeave={() => {
            onHover(null);
          }}
        >
          {byBranch(rows).map((group, i) => (
            <div key={`${group.branch} ${String(i)}`} role="presentation">
              {group.branch ? (
                <p
                  className="view-branch"
                  onMouseEnter={() => {
                    onHover(null);
                  }}
                >
                  {group.branch}
                </p>
              ) : null}
              {group.rows.map((row) => (
                <div
                  key={row.id}
                  role="listitem"
                  className={`view-task${row.picked ? " picked" : ""}${row.marks.status === "done" || row.marks.status === "cancelled" ? " is-done" : ""}`}
                  data-task={row.id}
                  onClick={(e) => {
                    onPick(row.id, e);
                  }}
                  onContextMenu={(e) => {
                    onMenu(row.id, e);
                  }}
                  onMouseEnter={() => {
                    onHover(row.id);
                  }}
                >
                  {row.marks.status ? (
                    <button
                      type="button"
                      className="view-task-status"
                      aria-label={`Status: ${statusLabel(row.marks.status)}`}
                      title={statusLabel(row.marks.status)}
                      onClick={(e) => {
                        e.stopPropagation();
                        onStatus(row.id);
                      }}
                    >
                      <StatusIcon status={row.marks.status} />
                    </button>
                  ) : null}
                  <span className="view-task-name truncate">{row.name}</span>
                  {row.run}
                  {row.marks.owner ? (
                    <IconMark
                      icon={ownerOf(row.marks.owner, people).icon}
                      name={ownerOf(row.marks.owner, people).name}
                      title={ownerOf(row.marks.owner, people).name}
                    />
                  ) : null}
                  {row.marks.priority ? <PriorityMark priority={row.marks.priority} /> : null}
                  {row.marks.due ? <DueMark due={row.marks.due} /> : null}
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
