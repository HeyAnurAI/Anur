/**
 * A task tracker (Linear, Jira, Asana) as a downloaded plugin gives it to
 * Anur: connect, create, read status, set status. Every tracker plugs into
 * the map through these, so Anur draws the box's tag, its card and its menu
 * the same way for each and keeps headings in step; the plugin only talks to
 * its service. Headless: types only.
 */

/** The five statuses a heading has, which every tracker's states are read as. */
export type TrackerStatus = "pending" | "in_progress" | "done" | "blocked" | "cancelled";

/** How urgent an issue is, as trackers rank it; a heading's One thing is Urgent. */
export type TrackerPriority = "urgent" | "high" | "medium" | "low";

/** Where a new issue goes: a Linear team, a Jira project. */
export type TrackerPlace = { id: string; key: string; name: string };

/**
 * Whether the plugin can sign in at all (`ready`), whether this Mac is signed
 * in, and the places a new issue can go.
 */
export type TrackerState = { ready: boolean; connected: boolean; places: TrackerPlace[] };

/** An issue as the map shows it: its card and the status its heading follows. */
export type TrackerIssue = {
  /** Its number, as its address holds it: `PIC-128`. */
  id: string;
  url: string;
  title: string;
  /** Its state in the tracker's own words: "In Review". */
  state: string;
  status: TrackerStatus;
  /** Who it's assigned to, by the name the card shows. */
  assignee: string | null;
  updatedAt: string;
  /** Who it's assigned to, to match with the space's people; absent from a plugin that doesn't say. */
  owner?: TrackerPerson | null;
  priority?: TrackerPriority | null;
  /** When it's due, `YYYY-MM-DD`. */
  due?: string | null;
  /**
   * The issue it sits under, by number, where the tracker nests issues (Linear's
   * sub-issues, Jira's sub-tasks); absent from one that doesn't.
   */
  parent?: string | null;
};

/** Someone in a place (a Linear team's member), brought into the space so tasks can be theirs. */
export type TrackerPerson = { name: string; email: string | null };

/** What changes on an issue: each field given is set, null clears it. */
export type TrackerPatch = {
  status?: TrackerStatus;
  title?: string;
  /** Matched to the tracker's people by email, then by name; null unassigns. */
  owner?: TrackerPerson | null;
  priority?: TrackerPriority | null;
  due?: string | null;
  /** The issue to sit under, by number; null to sit under none. */
  parent?: string | null;
};

/** What a new issue starts with besides its name. */
export type TrackerNew = {
  /** Where the box sits, its text and the way back to it (core's `issueDescription`). */
  description?: string;
  /** The box's status, so a new issue doesn't start in the team's default and pull the box back to it. */
  status?: TrackerStatus;
};

/**
 * What a tracker plugin's `activate` returns as `tracker`. A call that fails
 * throws an Error whose message a person can read; Anur shows it.
 */
export type TaskTracker = {
  /** Whether an issue's address is this tracker's own. */
  owns(url: string): boolean;
  state(): Promise<TrackerState>;
  /** Signs this Mac in, in the browser; answers once it comes back or gives up. */
  connect(): Promise<TrackerState>;
  disconnect(): Promise<void>;
  /** A new issue named `title` in that place; `more` is what a tracker can take of it. */
  create(title: string, place: string, more?: TrackerNew): Promise<TrackerIssue>;
  /** Each issue by its number; one left out was deleted or can't be seen. */
  read(ids: readonly string[]): Promise<TrackerIssue[]>;
  /** Moves the issue to the tracker's state for that status. */
  setStatus(id: string, status: TrackerStatus): Promise<void>;
  /**
   * Optional: calls `changed` when the tracker hears an issue changed (a
   * webhook relay), with the issue's number when it knows it, so Anur reads it
   * then, not only on its timer. Returns the stop.
   */
  watch?(changed: (issue?: string) => void): () => void;
  /** Optional: changes several fields at once; a plugin without it gets status only. */
  update?(id: string, patch: TrackerPatch): Promise<void>;
  /** Optional: issues in a place whose number or title matches, to link one that exists. */
  search?(query: string, place: string | null): Promise<TrackerIssue[]>;
  /** Optional: the active people in a place, so a space linked to it knows its team. */
  members?(place: string): Promise<TrackerPerson[]>;
};
