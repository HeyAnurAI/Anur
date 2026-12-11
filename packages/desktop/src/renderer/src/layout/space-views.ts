/**
 * The left rail's three views of the whole space: every chat, this person's
 * open tasks, and the decisions that hold. Each is a tab, as the Repos view is.
 */
import type { Response } from "../../../shared/ipc-contract.ts";

export const CHATS_TAB = "anur:chats";
export const MY_TASKS_TAB = "anur:my-tasks";
export const DECISIONS_TAB = "anur:decisions";

export const SPACE_VIEWS = [CHATS_TAB, MY_TASKS_TAB, DECISIONS_TAB] as const;
export type SpaceView = (typeof SPACE_VIEWS)[number];

export const isSpaceView = (p: string | null | undefined): p is SpaceView =>
  (SPACE_VIEWS as readonly string[]).includes(p ?? "");

export const SPACE_VIEW_TITLES: Record<SpaceView, string> = {
  [CHATS_TAB]: "Chats",
  [MY_TASKS_TAB]: "My tasks",
  [DECISIONS_TAB]: "Decisions",
};

export type ChatRow = Response<"thread:recent">["threads"][number];
export type TaskRow = Response<"tasks:mine">["tasks"][number];
export type DecisionRow = Response<"decisions:all">["decisions"][number];

/** Whose chats the Chats view shows. */
export type ChatsWhose = "all" | "mine" | "team";

/** A doc's name as a group heads it: the folder's own chats are the whole space's. */
export const docLabel = (doc: string, folderDoc: string): string =>
  doc === folderDoc ? "Whole space" : doc.replace(/\.md$/i, "");

/** Where a search found a chat: its name, or a line of what was said, cut around the words. */
export type ChatHit = { chat: ChatRow; said: string | null };

const AROUND = 60;

/**
 * The chats that match a search, in the order given: every word must be in its
 * name or in what was said. A match only in what was said brings back that line.
 */
export function searchChats(chats: readonly ChatRow[], query: string): ChatHit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return chats.map((chat) => ({ chat, said: null }));
  const out: ChatHit[] = [];
  for (const chat of chats) {
    const title = chat.title.toLowerCase();
    const said = (chat.said ?? chat.last ?? "").toLowerCase();
    if (!words.every((w) => title.includes(w) || said.includes(w))) continue;
    if (words.every((w) => title.includes(w))) {
      out.push({ chat, said: null });
      continue;
    }
    const text = chat.said ?? chat.last ?? "";
    const at = said.indexOf(words.find((w) => !title.includes(w)) ?? words[0] ?? "");
    const line = text
      .slice(Math.max(0, at - AROUND), at + AROUND * 2)
      .replace(/\s+/g, " ")
      .trim();
    out.push({
      chat,
      said: (at > AROUND ? "…" : "") + line + (at + AROUND * 2 < text.length ? "…" : ""),
    });
  }
  return out;
}

/** Chats kept to whose they are: `by` is null for this person's own. */
export const chatsOf = (chats: readonly ChatRow[], whose: ChatsWhose): ChatRow[] =>
  whose === "all" ? [...chats] : chats.filter((c) => (c.by === null) === (whose === "mine"));

/** Items grouped by a key, groups in the order first seen. */
export function groupBy<T>(items: readonly T[], key: (t: T) => string): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const t of items) {
    const k = key(t);
    const g = groups.get(k);
    if (g) g.push(t);
    else groups.set(k, [t]);
  }
  return [...groups];
}

/** A task's group, as the list heads it: what's stuck first, then what's moving, then the rest. */
export function taskGroup(status: TaskRow["status"]): "Blocked" | "In progress" | "To do" {
  if (status === "blocked") return "Blocked";
  if (status === "pending") return "To do";
  return "In progress";
}

const GROUP_ORDER = ["Blocked", "In progress", "To do"];
const PRIORITY_ORDER = ["one-thing", "high", "medium", "low"];

const rank = (list: readonly string[], v: string | undefined) => {
  const i = v ? list.indexOf(v) : -1;
  return i < 0 ? list.length : i;
};

/** Tasks in the order the list shows them: by group, then priority, then the soonest due. */
export function sortTasks(tasks: readonly TaskRow[]): TaskRow[] {
  return [...tasks].sort(
    (a, b) =>
      rank(GROUP_ORDER, taskGroup(a.status)) - rank(GROUP_ORDER, taskGroup(b.status)) ||
      rank(PRIORITY_ORDER, a.priority) - rank(PRIORITY_ORDER, b.priority) ||
      (a.due ?? "9999").localeCompare(b.due ?? "9999"),
  );
}

/** A decision that waits on a person: two that disagree, or one whose date has passed. */
export const needsLook = (d: DecisionRow): boolean => !!d.disputes || !!d.lapsed;

/** Whose decisions the Decisions view shows. */
export type DecisionKind = DecisionRow["kind"];

export const DECISION_KINDS: readonly { kind: DecisionKind; label: string }[] = [
  { kind: "space", label: "This space" },
  { kind: "file", label: "On files" },
  { kind: "me", label: "Just me" },
];

/** Decisions that match a search, by their words, who made them or the file they're on. */
export function searchDecisions(list: readonly DecisionRow[], query: string): DecisionRow[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [...list];
  return list.filter((d) => {
    const text = [d.decision, d.who ?? "", d.doc ?? "", d.instead ?? ""].join(" ").toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** How My tasks groups its list: the two sides of its switch. */
export type TaskGrouping = "status" | "date";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const DAY_MS = 86_400_000;

/** A `YYYY-MM-DD` day as a local midnight. */
export function dayDate(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const daysFrom = (today: Date, day: string) =>
  Math.round((dayDate(day).getTime() - midnight(today).getTime()) / DAY_MS);

/** The Sunday that ends this week, on this Mac's calendar. */
const sundayOf = (today: Date) =>
  new Date(midnight(today).getTime() + ((7 - today.getDay()) % 7) * DAY_MS);

/**
 * A due date's group in the agenda: Overdue, Today, Tomorrow, Later this week,
 * Next week, Later in this month, then each month by name (with its year when
 * it isn't this one), and No date.
 */
export function dateGroup(due: string | undefined, today: Date = new Date()): string {
  if (!due) return "No date";
  const n = daysFrom(today, due);
  if (n < 0) return "Overdue";
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  const d = dayDate(due);
  const sunday = sundayOf(today);
  if (d <= sunday) return "Later this week";
  if (d.getTime() <= sunday.getTime() + 7 * DAY_MS) return "Next week";
  const month = MONTHS[d.getMonth()] ?? "";
  if (d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth())
    return `Later in ${month}`;
  return d.getFullYear() === today.getFullYear() ? month : `${month} ${String(d.getFullYear())}`;
}

/** How a due date reads on a row in the agenda: "Wed 16" for the next two weeks, else "Jan 8". */
export function agendaDate(due: string, today: Date = new Date()): string {
  const n = daysFrom(today, due);
  const d = dayDate(due);
  if (n > 1 && n < 14)
    return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()] ?? ""} ${String(d.getDate())}`;
  return `${(MONTHS[d.getMonth()] ?? "").slice(0, 3)} ${String(d.getDate())}`;
}

/** Tasks by when they're due: the soonest first, undated last, priority breaking ties. */
export function sortByDate(tasks: readonly TaskRow[]): TaskRow[] {
  return [...tasks].sort(
    (a, b) =>
      (a.due ?? "9999").localeCompare(b.due ?? "9999") ||
      rank(PRIORITY_ORDER, a.priority) - rank(PRIORITY_ORDER, b.priority),
  );
}

/** One bar of the agenda's strip: a week, or the overdue and undated ends. */
export type StripWeek = {
  label: string;
  count: number;
  kind: "late" | "now" | "week" | "undated";
  /** The agenda group its first task is in, to jump to. */
  group: string | null;
};

/** Overdue, this week and the eleven after it, and the undated: how many tasks each holds. */
export function agendaStrip(tasks: readonly TaskRow[], today: Date = new Date()): StripWeek[] {
  const monday = new Date(midnight(today).getTime() - ((today.getDay() + 6) % 7) * DAY_MS);
  const late = tasks.filter((t) => t.due && daysFrom(today, t.due) < 0);
  const out: StripWeek[] = [
    { label: "Overdue", count: late.length, kind: "late", group: late.length ? "Overdue" : null },
  ];
  for (let w = 0; w < 12; w++) {
    const from = monday.getTime() + w * 7 * DAY_MS;
    const to = from + 7 * DAY_MS;
    const inWeek = sortByDate(
      tasks.filter((t) => {
        if (!t.due) return false;
        const at = dayDate(t.due).getTime();
        return at >= from && at < to && daysFrom(today, t.due) >= 0;
      }),
    );
    const start = new Date(from);
    out.push({
      label:
        w === 0
          ? "This week"
          : `${(MONTHS[start.getMonth()] ?? "").slice(0, 3)} ${String(start.getDate())}`,
      count: inWeek.length,
      kind: w === 0 ? "now" : "week",
      group: inWeek[0] ? dateGroup(inWeek[0].due, today) : null,
    });
  }
  const undated = tasks.filter((t) => !t.due).length;
  out.push({
    label: "No date",
    count: undated,
    kind: "undated",
    group: undated ? "No date" : null,
  });
  return out;
}

export type ClosedRow = Response<"tasks:mine">["closed"][number];

/** When a closed task closed, as its row says it: "Today", "Yesterday", "Tue", "Dec 4". */
export function closedWhen(at: string, today: Date = new Date()): string {
  const d = new Date(at);
  const n = Math.round((midnight(today).getTime() - midnight(d).getTime()) / DAY_MS);
  if (n <= 0) return "Today";
  if (n === 1) return "Yesterday";
  if (n < 7) return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()] ?? "";
  return `${(MONTHS[d.getMonth()] ?? "").slice(0, 3)} ${String(d.getDate())}`;
}
