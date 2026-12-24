/**
 * The left rail's three views of the whole space, each in a tab: Chats, My tasks
 * and Decisions (layout/space-views.ts). Mock: AnurObsidian
 * `engineering/mocks/Mock - Chats Tasks Decisions Rail.html`.
 */
import { useEffect, useMemo, useState } from "react";
import { FOLDER_DOC } from "@anur/core";
import { AGENTS, type AgentId } from "../../../shared/agents.ts";
import { anur } from "../bridge.ts";
import {
  DECISION_KINDS,
  agendaDate,
  agendaStrip,
  chatsOf,
  closedWhen,
  dateGroup,
  docLabel,
  groupBy,
  needsLook,
  searchChats,
  searchDecisions,
  sortByDate,
  sortTasks,
  taskGroup,
  type ChatRow,
  type ClosedRow,
  type ChatsWhose,
  type DecisionKind,
  type DecisionRow,
  type TaskGrouping,
  type TaskRow,
} from "../layout/space-views.ts";
import { DueMark, PriorityMark, StatusIcon } from "../layout/marks.tsx";
import { AgentMark } from "./AgentMark.tsx";
import { AgentItems, openAgents } from "./AgentPicker.tsx";
import { ChevronDownIcon, DocIcon, SearchIcon } from "./Icons.tsx";
import { PrivateMark } from "./PrivateMark.tsx";
import { chatMenu, openRecent } from "./ThinkScope.tsx";
import { PanelMenu, PointMenu } from "./PanelMenu.tsx";
import { IssueTag, useTrackers, type TrackerView } from "./IssueOnMap.tsx";
import { openWebLink } from "./open-link.ts";
import { issueKey } from "@anur/core";

type EventName = Parameters<typeof anur.on>[0];

/** Each view's last read in this folder, so it draws at once when opened again. */
const lastRead = new Map<string, unknown>();

/** Forgets the views' last reads: another folder's lists aren't this one's. */
export function forgetSpaceViews(): void {
  lastRead.clear();
}

/**
 * Read once, then again on each of `events` and when the window comes back to the front.
 * Starts from the last read under `key`, refreshed behind it.
 */
function useLive<T>(key: string, load: () => Promise<T>, events: readonly EventName[]): T | null {
  const [value, setValue] = useState<T | null>(() => (lastRead.get(key) as T | undefined) ?? null);
  useEffect(() => {
    let live = true;
    let timer = 0;
    const read = () => {
      void load().then(
        (v) => {
          lastRead.set(key, v);
          if (live) setValue(v);
        },
        () => undefined,
      );
    };
    // Events come in bursts (a turn streams); one read after they settle.
    const soon = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(read, 400);
    };
    read();
    const offs = events.map((e) => anur.on(e, soon));
    window.addEventListener("focus", read);
    return () => {
      live = false;
      window.clearTimeout(timer);
      offs.forEach((off) => {
        off();
      });
      window.removeEventListener("focus", read);
    };
    // `events` is a constant list per view; only `load` changes what is read.
  }, [key, load]);
  return value;
}

/** "Just now", "12 minutes ago", "2 weeks ago", as a chat's message says it. */
function ago(at: string, now = Date.now()): string {
  const s = Math.max(0, (now - new Date(at).getTime()) / 1000);
  const units: [number, string][] = [
    [60 * 60 * 24 * 7, "week"],
    [60 * 60 * 24, "day"],
    [60 * 60, "hour"],
    [60, "minute"],
  ];
  for (const [size, name] of units) {
    const n = Math.floor(s / size);
    if (n >= 1) return `${String(n)} ${name}${n === 1 ? "" : "s"} ago`;
  }
  return "Just now";
}

/**
 * Opens a doc in this tab on the map, at a box: the map picks it and its camera flies there
 * (layout/map-camera.ts), as a link to a section does. A box is named by its own heading.
 */
function openAt(doc: string, path: readonly string[]) {
  const heading = path.length > 1 ? (path.at(-1) ?? null) : null;
  window.dispatchEvent(
    new CustomEvent("anur:open-path", { detail: { path: doc, heading, view: "map" } }),
  );
}

function Search({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <label className="rail-search">
      <SearchIcon />
      <input
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(e) => {
          onChange(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") onChange("");
        }}
      />
    </label>
  );
}

function Segments<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: readonly { id: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="rail-seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          className={value === o.id ? "on" : ""}
          onClick={() => {
            onChange(o.id);
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** The first read, before anything came back: grey rows where the list will be. */
function Loading() {
  return (
    <div className="rail-loading" aria-label="Loading" role="status">
      <span />
      <span />
      <span />
    </div>
  );
}

/** Nothing to list: what it is in one line, and how something gets here in a quieter one. */
function Empty({ title, how }: { title: string; how?: string }) {
  return (
    <div className="rail-empty">
      <p>{title}</p>
      {how ? <p className="how">{how}</p> : null}
    </div>
  );
}

/* ---------- Chats ---------- */

const WHOSE: readonly { id: ChatsWhose; label: string }[] = [
  { id: "all", label: "All" },
  { id: "mine", label: "Mine" },
  { id: "team", label: "Teammates'" },
];

const loadChats = () => anur.call("thread:recent", { all: true }).then((r) => r.threads);
const CHAT_EVENTS: readonly EventName[] = ["thread:event", "folder:changed", "people:changed"];

export function ChatsView({ writable = true }: { writable?: boolean }) {
  const loaded = useLive("chats", loadChats, CHAT_EVENTS);
  // What the menu changed here shows at once, before the next read confirms it.
  const [changed, setChanged] = useState<ReadonlyMap<string, Partial<ChatRow> | null>>(new Map());
  useEffect(() => {
    setChanged(new Map());
  }, [loaded]);
  const chats = loaded?.flatMap((c) => {
    const change = changed.get(c.id);
    return change === null ? [] : [{ ...c, ...change }];
  });
  const [query, setQuery] = useState("");
  const [whose, setWhose] = useState<ChatsWhose>("all");
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const hits = useMemo(
    () => searchChats(chatsOf(chats ?? [], whose), query),
    [chats, whose, query],
  );
  const groups = groupBy(hits, (h) => h.chat.about ?? h.chat.path);
  const patch = (id: string, change: Partial<ChatRow> | null) => {
    setChanged((m) => new Map(m).set(id, change === null ? null : { ...m.get(id), ...change }));
  };
  const rename = (t: ChatRow, value: string) => {
    setRenaming(null);
    const title = value.replace(/\s+/g, " ").trim();
    if (!title || title === t.title) return;
    patch(t.id, { title });
    void anur.call("thread:rename", { thread: t.id, path: t.path, title }).then((r) => {
      if (!r.ok) setError("That chat couldn't be renamed.");
    });
  };
  const menuChat = menu ? chats?.find((c) => c.id === menu.id) : undefined;
  return (
    <div className="rail-view" aria-label="Chats">
      <div className="rail-wrap narrow">
        <h1>Chats</h1>
        <div className="rail-tools">
          <Search value={query} onChange={setQuery} placeholder="Search chats and what was said" />
          <Segments value={whose} options={WHOSE} onChange={setWhose} label="Whose chats" />
        </div>
        {error ? <p className="rail-refused">{error}</p> : null}
        {chats === undefined ? (
          <Loading />
        ) : chats.length === 0 ? (
          <Empty
            title="No chats in this space yet."
            how="A chat started on any box, or on the whole space, shows here."
          />
        ) : hits.length === 0 ? (
          <Empty title={query ? "No chat says that." : "None here."} />
        ) : (
          groups.map(([where, list]) => (
            <section key={where}>
              <h2 className="rail-group">
                <DocIcon />
                {docLabel(where, FOLDER_DOC)}
                <span className="n">{list.length}</span>
              </h2>
              {list.map((h) =>
                renaming === h.chat.id ? (
                  <input
                    key={h.chat.id}
                    autoComplete="off"
                    className="rail-rename"
                    aria-label={`New name for ${h.chat.title}`}
                    defaultValue={h.chat.title}
                    autoFocus
                    onFocus={(e) => {
                      e.currentTarget.select();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") rename(h.chat, e.currentTarget.value);
                      if (e.key === "Escape") setRenaming(null);
                    }}
                    onBlur={(e) => {
                      rename(h.chat, e.currentTarget.value);
                    }}
                  />
                ) : (
                  <ChatLine
                    key={h.chat.id}
                    chat={h.chat}
                    said={h.said}
                    query={query}
                    onMenu={
                      writable
                        ? (x, y) => {
                            setError(null);
                            setMenu({ id: h.chat.id, x, y });
                          }
                        : null
                    }
                  />
                ),
              )}
            </section>
          ))
        )}
      </div>
      {menu && menuChat ? (
        <PointMenu
          label="This chat"
          at={menu}
          onClose={() => {
            setMenu(null);
          }}
        >
          {(close) =>
            chatMenu(
              menuChat,
              {
                shared: true,
                text: undefined,
                onRename: () => {
                  setRenaming(menuChat.id);
                },
                onOpen: () => {
                  openRecent(menuChat, null);
                },
                patch,
                onError: setError,
              },
              close,
            )
          }
        </PointMenu>
      ) : null}
    </div>
  );
}

/** Text with each searched word marked. */
function Marked({ text, query }: { text: string; query: string }) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return <>{text}</>;
  const re = new RegExp(
    `(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`,
    "gi",
  );
  return <>{text.split(re).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}</>;
}

function ChatLine({
  chat,
  said,
  query,
  onMenu,
}: {
  chat: ChatRow;
  said: string | null;
  query: string;
  /** Its right-click menu, as Recent's rows have; none in a read-only space. */
  onMenu: ((x: number, y: number) => void) | null;
}) {
  const where = chat.where.kind === "section" ? chat.where.path.at(-1) : null;
  return (
    <div className="rail-chat">
      <button
        type="button"
        className="rail-row"
        onClick={() => {
          openRecent(chat, null);
        }}
        onContextMenu={(e) => {
          if (!onMenu) return;
          e.preventDefault();
          onMenu(e.clientX, e.clientY);
        }}
      >
        <AgentMark agent={chat.agent} />
        <span className="name">
          <Marked text={chat.title} query={query} />
          {where && where !== chat.title ? <span className="where">{where}</span> : null}
        </span>
        {chat.private ? <PrivateMark /> : null}
        <span className="meta">{chat.by ?? "You"}</span>
        <span className="meta when">{ago(chat.at)}</span>
      </button>
      {said ? (
        <div className="rail-said">
          <Marked text={said} query={query} />
        </div>
      ) : null}
      {chat.last ? (
        <div className="rail-card" role="tooltip">
          <div className="h">{AGENTS[chat.agent].name}</div>
          {chat.last}
        </div>
      ) : null}
    </div>
  );
}

/* ---------- My tasks ---------- */

const GROUPINGS: readonly { id: TaskGrouping; label: string }[] = [
  { id: "status", label: "By status" },
  { id: "date", label: "By date" },
];

const loadTasks = () => anur.call("tasks:mine", {});
const TASK_EVENTS: readonly EventName[] = [
  "doc:changed",
  "map:marks-changed",
  "folder:changed",
  "people:changed",
  "thread:event",
];

/** The agents switched on, and the one new chats start on. */
function useAgents(): { on: AgentId[]; first: AgentId | null } {
  const [agents, setAgents] = useState<{ on: AgentId[]; first: AgentId | null }>({
    on: [],
    first: null,
  });
  useEffect(() => {
    const read = () => {
      void Promise.all([anur.call("agents:list", {}), anur.call("settings:get", {})]).then(
        ([a, s]) => {
          const on = a.agents.filter((r) => r.on).map((r) => r.id);
          setAgents({ on, first: on.includes(s.defaultAgent) ? s.defaultAgent : (on[0] ?? null) });
        },
      );
    };
    read();
    window.addEventListener("anur:settings-changed", read);
    const off = anur.on("agents:changed", read);
    return () => {
      window.removeEventListener("anur:settings-changed", read);
      off();
    };
  }, []);
  return agents;
}

const taskKey = (t: TaskRow) => `${t.doc}#${t.path.join(" › ")}`;
const PICKS_KEY = "anur.myTasks.agents";
const GROUPING_KEY = "anur.myTasks.grouping";

/** The agent picked for each task, kept on this Mac so the next Execute starts on it. */
function readPicks(): Record<string, AgentId> {
  try {
    return JSON.parse(localStorage.getItem(PICKS_KEY) ?? "{}") as Record<string, AgentId>;
  } catch {
    return {};
  }
}

export function MyTasksView() {
  const mine = useLive("tasks", loadTasks, TASK_EVENTS);
  const tasks = mine?.tasks ?? null;
  const trackers = useTrackers((tasks ?? []).flatMap((t) => (t.issue ? [t.issue] : [])));
  const agents = useAgents();
  const [grouping, setGrouping] = useState<TaskGrouping>(() =>
    localStorage.getItem(GROUPING_KEY) === "date" ? "date" : "status",
  );
  const [picks, setPicks] = useState(readPicks);
  /** Tasks this view just started, by key, with their chat. */
  const [started, setStarted] = useState<Record<string, string>>({});
  const [refused, setRefused] = useState<string | null>(null);
  const pick = (t: TaskRow, agent: AgentId) => {
    const next = { ...picks, [taskKey(t)]: agent };
    setPicks(next);
    localStorage.setItem(PICKS_KEY, JSON.stringify(next));
  };
  const agentOf = (t: TaskRow): AgentId | null => {
    const kept = picks[taskKey(t)];
    return kept && agents.on.includes(kept) ? kept : agents.first;
  };
  const execute = async (t: TaskRow) => {
    setRefused(null);
    const agent = agentOf(t);
    const r = await anur.call("task:execute", {
      path: t.doc,
      section: { index: t.index, path: t.path },
      ...(agent ? { agent } : {}),
    });
    if (r.kind !== "started") {
      setRefused(r.reason);
      return;
    }
    setStarted((s) => ({ ...s, [taskKey(t)]: r.thread }));
    // Its chat opens at once, as Execute on the map does: watch it, answer it, stop it.
    openChat(t, r.thread);
  };
  function openChat(t: TaskRow, thread: string) {
    openAt(t.doc, t.path);
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent("anur:open-thread", { detail: { thread } }));
    }, 500);
  }
  const row = {
    trackerOf: trackers.trackerOf,
    agents: agents.on,
    agentOf,
    pick,
    execute: (t: TaskRow) => void execute(t),
    started,
    openChat,
  };
  return (
    <div className="rail-view" aria-label="My tasks">
      <div className="rail-wrap">
        <div className="rail-head">
          <h1>My tasks</h1>
          {tasks?.length ? (
            <Segments
              value={grouping}
              options={GROUPINGS}
              onChange={(g) => {
                setGrouping(g);
                localStorage.setItem(GROUPING_KEY, g);
              }}
              label="Group tasks"
            />
          ) : null}
        </div>
        {refused ? <p className="rail-refused">{refused}</p> : null}
        {tasks === null ? (
          <Loading />
        ) : tasks.length === 0 ? (
          <Empty
            title="Nothing to do."
            how="A box you own that isn't Done or Cancelled shows here, from every doc in the space."
          />
        ) : grouping === "date" ? (
          <Agenda tasks={tasks} row={row} />
        ) : (
          groupBy(sortTasks(tasks), (t) => taskGroup(t.status)).map(([g, list]) => (
            <section key={g}>
              <h2 className="rail-group">
                {g}
                <span className="n">{list.length}</span>
              </h2>
              {list.map((t) => (
                <TaskLine key={taskKey(t)} task={t} {...row} />
              ))}
            </section>
          ))
        )}
        {mine?.closed.length ? <RecentlyClosed closed={mine.closed} /> : null}
      </div>
    </div>
  );
}

type RowProps = {
  /** The tracker a linked issue is in, when its plugin is on: its mark beside the number. */
  trackerOf: (url: string | undefined) => TrackerView | null;
  agents: AgentId[];
  agentOf: (t: TaskRow) => AgentId | null;
  pick: (t: TaskRow, a: AgentId) => void;
  execute: (t: TaskRow) => void;
  started: Record<string, string>;
  openChat: (t: TaskRow, thread: string) => void;
};

/** A linked issue, as the map shows it: the tracker's mark and its number, opening it. */
function Issue({ url, tracker }: { url: string; tracker: TrackerView | null }) {
  const open = () => void openWebLink(url);
  return tracker ? (
    <IssueTag url={url} tracker={tracker} open={false} offline={false} gone={false} onOpen={open} />
  ) : (
    <button type="button" className="map-issue" title={url} onClick={open}>
      <span>{issueKey(url) ?? "Issue"}</span>
    </button>
  );
}

/** Which agent runs it, then Execute; once started, its chat. */
function RunControls({ task, ...p }: { task: TaskRow } & RowProps) {
  const thread = p.started[taskKey(task)];
  if (thread)
    return (
      <button
        type="button"
        className="rail-btn"
        onClick={() => {
          p.openChat(task, thread);
        }}
      >
        <span className="rail-spin" aria-hidden="true" />
        Open chat
      </button>
    );
  const agent = p.agentOf(task);
  if (!agent)
    return (
      <button type="button" className="rail-btn" onClick={openAgents}>
        Switch on an agent…
      </button>
    );
  return (
    <span className="rail-run">
      {p.agents.length > 1 ? (
        <PanelMenu
          label={`Agent for ${task.path.at(-1) ?? "task"}`}
          title={`Run on ${AGENTS[agent].name}`}
          className="rail-agent"
          button={
            <>
              <AgentMark agent={agent} />
              <span>{AGENTS[agent].name}</span>
              <span className="chev">
                <ChevronDownIcon />
              </span>
            </>
          }
        >
          {(close) => (
            <AgentItems
              agents={p.agents}
              value={agent}
              onPick={(next) => {
                close();
                if (next !== agent) p.pick(task, next);
              }}
              onMore={() => {
                close();
                openAgents();
              }}
            />
          )}
        </PanelMenu>
      ) : (
        <span className="rail-agent lone" title={`Run on ${AGENTS[agent].name}`}>
          <AgentMark agent={agent} />
          <span>{AGENTS[agent].name}</span>
        </span>
      )}
      <button
        type="button"
        className="rail-exec"
        onClick={() => {
          p.execute(task);
        }}
      >
        Execute
      </button>
    </span>
  );
}

function TaskLine({
  task,
  dated = true,
  dateLabel,
  ...p
}: { task: TaskRow; dated?: boolean; dateLabel?: string | undefined } & RowProps) {
  const name = task.path.at(-1) ?? task.doc;
  const where = [docLabel(task.doc, FOLDER_DOC), ...task.path.slice(1, -1)].join(" › ");
  return (
    <div className="rail-task">
      <StatusIcon status={task.status} />
      <button
        type="button"
        className="text"
        title="Open on the map"
        onClick={() => {
          openAt(task.doc, task.path);
        }}
      >
        <span className="title">{name}</span>
        <span className="sub">
          <span>{where}</span>
          {task.due && dated ? (
            dateLabel ? (
              <span className={`map-due${dateGroup(task.due) === "Overdue" ? " late" : ""}`}>
                {dateLabel}
              </span>
            ) : (
              <DueMark due={task.due} />
            )
          ) : null}
          {task.priority ? <PriorityMark priority={task.priority} /> : null}
        </span>
      </button>
      {task.issue ? <Issue url={task.issue} tracker={p.trackerOf(task.issue)} /> : null}
      <RunControls task={task} {...p} />
    </div>
  );
}

/**
 * Tasks by when they're due, as an agenda: Overdue, Today, Tomorrow, this week,
 * next week, then by month, and those with no date. Every row runs as in By
 * status. Over it, a strip of the weeks ahead shows where the work bunches up;
 * a week jumps to its tasks.
 */
function Agenda({ tasks, row }: { tasks: TaskRow[]; row: RowProps }) {
  const today = useMemo(() => new Date(), []);
  const groups = groupBy(sortByDate(tasks), (t) => dateGroup(t.due, today));
  const jump = (group: string) => {
    document
      .querySelector(`[data-agenda="${CSS.escape(group)}"]`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return (
    <>
      <div className="rail-strip" role="group" aria-label="Weeks ahead">
        {agendaStrip(tasks, today).map((w) => (
          <button
            key={w.label}
            type="button"
            className={`wk ${w.kind}`}
            disabled={!w.group}
            title={`${w.label}: ${String(w.count)}`}
            onClick={() => {
              if (w.group) jump(w.group);
            }}
          >
            <span className="bars">
              {Array.from({ length: Math.min(w.count, 6) }, (_, i) => (
                <i key={i} />
              ))}
            </span>
            <span className="wl">{w.label}</span>
          </button>
        ))}
      </div>
      {groups.map(([g, list]) => (
        <section key={g} data-agenda={g}>
          <h2 className={`rail-group${g === "Overdue" ? " late" : ""}`}>
            {g}
            <span className="n">{list.length}</span>
          </h2>
          {list.map((t) => (
            <TaskLine
              key={taskKey(t)}
              task={t}
              dated={g !== "Today" && g !== "Tomorrow" && g !== "No date"}
              dateLabel={t.due ? agendaDate(t.due, today) : undefined}
              {...row}
            />
          ))}
        </section>
      ))}
    </>
  );
}

/** Done and cancelled in the last 7 days, folded at the foot of the list, each to reopen. */
function RecentlyClosed({ closed }: { closed: ClosedRow[] }) {
  const [open, setOpen] = useState(false);
  const [reopened, setReopened] = useState<ReadonlySet<string>>(new Set());
  const shown = closed.filter((c) => !reopened.has(`${c.doc}#${c.path.join(" › ")}`));
  if (!shown.length) return null;
  return (
    <section className="rail-closed">
      <button
        type="button"
        className="rail-group fold"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
        }}
      >
        <span className={`chev${open ? " open" : ""}`}>
          <ChevronDownIcon />
        </span>
        Done and cancelled
        <span className="n">last 7 days · {shown.length}</span>
      </button>
      {open
        ? shown.map((c) => {
            const key = `${c.doc}#${c.path.join(" › ")}`;
            return (
              <div key={key} className="rail-task closed">
                <StatusIcon status={c.status} />
                <button
                  type="button"
                  className="text"
                  onClick={() => {
                    openAt(c.doc, c.path);
                  }}
                >
                  <span className="title">{c.path.at(-1)}</span>
                  <span className="sub">
                    <span>{[docLabel(c.doc, FOLDER_DOC), ...c.path.slice(1, -1)].join(" › ")}</span>
                    <span>
                      {c.status === "done" ? "Done" : "Cancelled"} {closedWhen(c.at)}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  className="rail-btn"
                  onClick={() => {
                    void anur.call("task:reopen", { path: c.doc, section: c.path }).then((r) => {
                      if (r.ok) setReopened((s) => new Set([...s, key]));
                    });
                  }}
                >
                  Reopen
                </button>
              </div>
            );
          })
        : null}
    </section>
  );
}

/* ---------- Decisions ---------- */

const loadDecisions = () => anur.call("decisions:all", {}).then((r) => r.decisions);
const DECISION_EVENTS: readonly EventName[] = ["thread:event", "folder:changed", "doc:changed"];

export function DecisionsView() {
  // Read again after a Keep or Drop here, which no event announces.
  const [version, setVersion] = useState(0);
  const load = useMemo(() => () => loadDecisions(), [version]);
  const decisions = useLive("decisions", load, DECISION_EVENTS);
  const [kind, setKind] = useState<DecisionKind | null>(null);
  const [query, setQuery] = useState("");
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const all = (decisions ?? []).filter((d) => !gone.has(d.id));
  const shown = searchDecisions(
    all.filter((d) => !kind || d.kind === kind),
    query,
  );
  const look = shown.filter(needsLook);
  const byId = (id: string) => all.find((d) => d.id === id);
  const revise = async (d: DecisionRow, action: "keep" | "drop") => {
    const r = await anur.call("decision:revise", { thread: "", home: d.home, id: d.id, action });
    if (r.kind !== "ok") return;
    if (action === "drop") setGone((g) => new Set([...g, d.id]));
    setVersion((v) => v + 1);
  };
  const edit = async (d: DecisionRow, decision: string) => {
    const text = decision.replace(/\s+/g, " ").trim();
    if (!text || text === d.decision) return;
    const r = await anur.call("decision:edit", { home: d.home, id: d.id, decision: text });
    if (r.ok) setGone((g) => new Set([...g, d.id]));
    setVersion((v) => v + 1);
  };
  return (
    <div className="rail-view" aria-label="Decisions">
      <div className="rail-wrap">
        <h1>Decisions</h1>
        {decisions === null ? (
          <Loading />
        ) : all.length === 0 ? (
          <Empty
            title="No decisions yet."
            how="When you tell your agent how something should be, or correct it, the decision is kept here and every agent in the space follows it."
          />
        ) : (
          <>
            <div className="rail-kinds">
              {DECISION_KINDS.map((k) => (
                <button
                  key={k.kind}
                  type="button"
                  className={kind === k.kind ? "on" : ""}
                  aria-pressed={kind === k.kind}
                  onClick={() => {
                    setKind(kind === k.kind ? null : k.kind);
                  }}
                >
                  <span className="k">
                    {k.kind === "me" ? <PrivateMark /> : null}
                    {k.label}
                  </span>
                  <span className="v">{all.filter((d) => d.kind === k.kind).length}</span>
                </button>
              ))}
            </div>
            <div className="rail-tools">
              <Search value={query} onChange={setQuery} placeholder="Search decisions" />
            </div>
            {shown.length === 0 ? (
              <Empty title={query ? "No decision says that." : "None here."} />
            ) : null}
            {look.length ? (
              <section>
                <h2 className="rail-group warn">
                  Needs a look<span className="n">{look.length}</span>
                </h2>
                {look.map((d) => (
                  <Decision
                    key={d.id}
                    d={d}
                    query={query}
                    revise={revise}
                    edit={edit}
                    byId={byId}
                  />
                ))}
              </section>
            ) : null}
            {DECISION_KINDS.map(({ kind: k, label }) => {
              const list = shown.filter((d) => d.kind === k && !needsLook(d));
              if (!list.length) return null;
              return (
                <section key={k}>
                  <h2 className="rail-group">
                    {label}
                    <span className="n">{list.length}</span>
                  </h2>
                  {k === "file"
                    ? groupBy(list, (d) => d.doc ?? "").map(([doc, ds]) => (
                        <div key={doc}>
                          <h3 className="rail-file">
                            <DocIcon />
                            {doc}
                          </h3>
                          {ds.map((d) => (
                            <Decision
                              key={d.id}
                              d={d}
                              query={query}
                              revise={revise}
                              edit={edit}
                              byId={byId}
                            />
                          ))}
                        </div>
                      ))
                    : list.map((d) => (
                        <Decision
                          key={d.id}
                          d={d}
                          query={query}
                          revise={revise}
                          edit={edit}
                          byId={byId}
                        />
                      ))}
                </section>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}

function Decision({
  d,
  query,
  revise,
  edit,
  byId,
}: {
  d: DecisionRow;
  query: string;
  revise: (d: DecisionRow, action: "keep" | "drop") => Promise<void>;
  /** Kept in new words: this person's from then on. */
  edit: (d: DecisionRow, decision: string) => Promise<void>;
  byId: (id: string) => DecisionRow | undefined;
}) {
  const date = new Date(d.at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const [editing, setEditing] = useState(false);
  const done = (value: string | null) => {
    setEditing(false);
    if (value !== null) void edit(d, value);
  };
  return (
    <div className={`rail-decision${needsLook(d) ? " warn" : ""}${editing ? " editing" : ""}`}>
      <div className="body">
        {editing ? (
          <textarea
            className="rail-decision-edit"
            aria-label="The decision, in new words"
            defaultValue={d.decision}
            maxLength={400}
            rows={2}
            autoFocus
            onFocus={(e) => {
              e.currentTarget.select();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                done(e.currentTarget.value);
              }
              if (e.key === "Escape") done(null);
            }}
            onBlur={(e) => {
              done(e.currentTarget.value);
            }}
          />
        ) : (
          <p
            className="text"
            onDoubleClick={() => {
              setEditing(true);
            }}
          >
            {d.kind === "me" ? <PrivateMark /> : null}
            <Marked text={d.decision} query={query} />
          </p>
        )}
        <p className="by">
          {d.disputes ? (
            <span className="flag">
              Disagrees with {d.disputes.who ?? "another"}: “{d.disputes.decision}”
            </span>
          ) : d.lapsed ? (
            <span className="flag">Its date passed: {d.until}</span>
          ) : null}
          {d.who ? <span>{d.who}</span> : null}
          <span>{date}</span>
          {d.instead ? <span>Instead of: {d.instead}</span> : null}
          {d.everywhere ? <span className="chip">Every space</span> : null}
          {d.kind === "file" && d.doc && d.section?.length ? (
            <button
              type="button"
              className="link"
              onClick={() => {
                openAt(d.doc ?? "", d.section ?? []);
              }}
            >
              {d.section.at(-1)}
            </button>
          ) : d.doc ? (
            <button
              type="button"
              className="link"
              onClick={() => {
                openAt(d.doc ?? "", []);
              }}
            >
              Open the file
            </button>
          ) : null}
        </p>
      </div>
      <div className="acts">
        {d.lapsed ? (
          <button type="button" className="rail-btn dark" onClick={() => void revise(d, "keep")}>
            Still holds
          </button>
        ) : null}
        {d.disputes ? (
          <button
            type="button"
            className="rail-btn dark"
            onClick={() => {
              const other = d.disputes ? byId(d.disputes.id) : undefined;
              if (other) void revise(other, "drop");
            }}
          >
            Keep this one
          </button>
        ) : null}
        <button
          type="button"
          className="rail-btn"
          onClick={() => {
            setEditing(true);
          }}
        >
          Edit
        </button>
        <button type="button" className="rail-btn" onClick={() => void revise(d, "drop")}>
          Drop
        </button>
      </div>
    </div>
  );
}

/** This person's open tasks, for the count on the rail's Tasks button. */
export function useOpenTaskCount(folder: string | null): number {
  const load = useMemo(
    () => () =>
      folder ? anur.call("tasks:mine", {}).then((r) => r.tasks.length) : Promise.resolve(0),
    [folder],
  );
  return useLive("open-tasks", load, TASK_EVENTS) ?? 0;
}
