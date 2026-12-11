import { describe, expect, it } from "vitest";
import {
  agendaDate,
  agendaStrip,
  chatsOf,
  closedWhen,
  dateGroup,
  searchChats,
  searchDecisions,
  sortByDate,
  sortTasks,
  taskGroup,
  type ChatRow,
  type DecisionRow,
  type TaskRow,
} from "./space-views.ts";

const chat = (over: Partial<ChatRow>): ChatRow => ({
  id: "t1",
  path: "Plan.md",
  title: "Pricing tiers",
  where: { kind: "doc" },
  at: "2026-12-10T10:00:00.000Z",
  last: null,
  agent: "claude-code",
  by: null,
  owner: null,
  messages: 2,
  ...over,
});

describe("Chats", () => {
  const chats = [
    chat({ id: "a", title: "Pricing tiers", said: "Three tiers.\nA pilot price for agencies." }),
    chat({ id: "b", title: "Pilot LOI", by: "Duy" }),
    chat({ id: "c", title: "Retries", said: "Nothing about it." }),
  ];

  it("keeps mine or my teammates'", () => {
    expect(chatsOf(chats, "mine").map((c) => c.id)).toEqual(["a", "c"]);
    expect(chatsOf(chats, "team").map((c) => c.id)).toEqual(["b"]);
    expect(chatsOf(chats, "all")).toHaveLength(3);
  });

  it("finds a chat by its name, or by what was said with that line", () => {
    const hits = searchChats(chats, "pilot");
    expect(hits.map((h) => h.chat.id)).toEqual(["a", "b"]);
    expect(hits[0]?.said).toContain("pilot price for agencies");
    expect(hits[1]?.said).toBeNull();
  });

  it("needs every word, in the name or what was said", () => {
    expect(searchChats(chats, "pricing agencies").map((h) => h.chat.id)).toEqual(["a"]);
    expect(searchChats(chats, "pricing retries")).toEqual([]);
    expect(searchChats(chats, "  ")).toHaveLength(3);
  });
});

const task = (over: Partial<TaskRow>): TaskRow => ({
  doc: "Plan.md",
  path: ["Plan", "Task"],
  index: 1,
  status: "pending",
  ...over,
});

describe("My tasks", () => {
  // Friday 11 December 2026, the week ending Sunday the 13th.
  const today = new Date(2026, 11, 11, 15, 0);

  it("groups by status, the stuck first and the most pressing on top", () => {
    expect(taskGroup("blocked")).toBe("Blocked");
    expect(taskGroup("quarter")).toBe("In progress");
    const sorted = sortTasks([
      task({ path: ["P", "low"], priority: "low" }),
      task({ path: ["P", "late"], due: "2026-12-01" }),
      task({ path: ["P", "doing"], status: "in_progress" }),
      task({ path: ["P", "top"], priority: "one-thing" }),
      task({ path: ["P", "stuck"], status: "blocked" }),
    ]);
    expect(sorted.map((t) => t.path[1])).toEqual(["stuck", "doing", "top", "low", "late"]);
  });

  it("groups by date as an agenda, near days first and then by month", () => {
    const g = (due?: string) => dateGroup(due, today);
    expect(g("2026-12-01")).toBe("Overdue");
    expect(g("2026-12-11")).toBe("Today");
    expect(g("2026-12-12")).toBe("Tomorrow");
    expect(g("2026-12-13")).toBe("Later this week");
    expect(g("2026-12-20")).toBe("Next week");
    expect(g("2026-12-29")).toBe("Later in December");
    expect(g("2027-01-08")).toBe("January 2027");
    expect(g(undefined)).toBe("No date");
    expect(dateGroup("2026-03-02", new Date(2026, 0, 5))).toBe("March");
  });

  it("says a near date by its weekday and a far one by its month", () => {
    expect(agendaDate("2026-12-16", today)).toBe("Wed 16");
    expect(agendaDate("2027-01-08", today)).toBe("Jan 8");
    expect(agendaDate("2026-12-07", today)).toBe("Dec 7");
  });

  it("puts the soonest first and the undated last", () => {
    const sorted = sortByDate([
      task({ path: ["P", "none"] }),
      task({ path: ["P", "later"], due: "2027-01-08" }),
      task({ path: ["P", "soon"], due: "2026-12-12" }),
    ]);
    expect(sorted.map((t) => t.path[1])).toEqual(["soon", "later", "none"]);
  });

  it("counts the overdue, each of twelve weeks from this one, and the undated", () => {
    const strip = agendaStrip(
      [
        task({ due: "2026-12-01" }),
        task({ due: "2026-12-11" }),
        task({ due: "2026-12-12" }),
        task({ due: "2026-12-16" }),
        task({ due: "2027-06-01" }),
        task({}),
      ],
      today,
    );
    expect(strip).toHaveLength(14);
    expect(strip[0]).toMatchObject({ label: "Overdue", count: 1, group: "Overdue" });
    expect(strip[1]).toMatchObject({ label: "This week", count: 2, kind: "now", group: "Today" });
    expect(strip[2]).toMatchObject({ label: "Dec 14", count: 1, group: "Next week" });
    expect(strip[3]).toMatchObject({ count: 0, group: null });
    expect(strip.at(-1)).toMatchObject({ label: "No date", count: 1 });
    // Past twelve weeks it's in no bar, but still in the list.
    expect(strip.reduce((n, w) => n + w.count, 0)).toBe(5);
  });

  it("says when a closed task closed", () => {
    expect(closedWhen("2026-12-11T09:00:00", today)).toBe("Today");
    expect(closedWhen("2026-12-10T09:00:00", today)).toBe("Yesterday");
    expect(closedWhen("2026-12-08T09:00:00", today)).toBe("Tue");
  });
});

describe("Decisions", () => {
  const d = (over: Partial<DecisionRow>): DecisionRow => ({
    id: "d1",
    home: "",
    kind: "space",
    decision: "Retries back off",
    quote: null,
    instead: null,
    until: null,
    who: "Priya",
    at: "2026-12-01T10:00:00.000Z",
    ...over,
  });

  it("finds a decision by its words, who made it or its file", () => {
    const list = [
      d({ id: "a" }),
      d({ id: "b", decision: "Daily boxes start with the outcome", who: "Duy", doc: "Team.md" }),
    ];
    expect(searchDecisions(list, "retries").map((x) => x.id)).toEqual(["a"]);
    expect(searchDecisions(list, "duy").map((x) => x.id)).toEqual(["b"]);
    expect(searchDecisions(list, "team.md").map((x) => x.id)).toEqual(["b"]);
    expect(searchDecisions(list, "")).toHaveLength(2);
  });
});
