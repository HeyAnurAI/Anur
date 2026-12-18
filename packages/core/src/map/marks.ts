import { z } from "zod";
import { DeviceId } from "../ids.ts";

/**
 * A section's map marks, written at the end of its heading (heading-marks.ts); before 2026-12-02 kept by section ID in `docs/<doc>/marks/<device>.json`
 * so agents and trackers can read them: its status, its owner, its priority, as on
 * Living Map, and the tracker issue it is linked to. Each mark changes apart: for each, the newest entry on any device wins.
 */
/**
 * The statuses Linear and most trackers use. `quarter` and `three_quarters` were set
 * while status was progress in steps (2026-11-24): still read, shown as In progress.
 */
export const SECTION_STATUSES = [
  "pending",
  "quarter",
  "in_progress",
  "three_quarters",
  "done",
  "blocked",
  "cancelled",
] as const;
export const SectionStatus = z.enum(SECTION_STATUSES);
export type SectionStatus = z.infer<typeof SectionStatus>;

export const SECTION_PRIORITIES = ["one-thing", "high", "medium", "low"] as const;
export const SectionPriority = z.enum(SECTION_PRIORITIES);
export type SectionPriority = z.infer<typeof SectionPriority>;

/** A box's color (36.3): its fill on the map, and the boxes under it that have none of their own. */
export const SECTION_COLORS = [
  "red",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "brown",
  "gray",
] as const;
export const NamedColor = z.enum(SECTION_COLORS);
export type NamedColor = z.infer<typeof NamedColor>;
/** A color of the person's own picking, as `#rrggbb` in lower case. */
export type HexColor = `#${string}`;
const HEX = /^#[0-9a-f]{6}$/;
export const isHexColor = (v: unknown): v is HexColor => typeof v === "string" && HEX.test(v);
/** One of the named colors, or the person's own. */
export const SectionColor = z.union([NamedColor, z.custom<HexColor>(isHexColor)]);
export type SectionColor = z.infer<typeof SectionColor>;

/** A due date (35.4), as the Obsidian Tasks plugin writes one: `2027-04-14`. */
export const DueDate = z.iso.date();

const At = z.iso.datetime({ precision: 3 });
/** A person by their handle, as `people/` names them. */
const Handle = z.string().min(1).max(80);
const ISSUE_URL = /^https:\/\/[\w.-]+(?::\d+)?((?:\/[\w%.~-]*)+)$/;
const ISSUE_KEY = /^[A-Z0-9]+-\d+$/;

/**
 * An issue's number, such as `PIC-128`, from its address in any task tracker:
 * the first part of the address shaped like one, as in
 * `https://linear.app/<workspace>/issue/PIC-128/...` or
 * `https://<site>.atlassian.net/browse/PROJ-12`. Null for anything else.
 */
export function issueKey(url: string | null | undefined): string | null {
  const path = ISSUE_URL.exec(url ?? "")?.[1];
  return path?.split("/").find((part) => ISSUE_KEY.test(part)) ?? null;
}

/** An issue in a task tracker by its web address, which names its number. */
export const IssueUrl = z
  .string()
  .max(500)
  .refine((url) => issueKey(url) !== null, "not an issue's address");

/** A Linear issue's address, as the marks files kept it before marks moved into headings. */
const LinearIssueUrl = z
  .string()
  .max(500)
  .regex(/^https:\/\/linear\.app\/[\w-]+\/issue\/[A-Z0-9]+-\d+(\/[\w%-]*)?$/);

const Entry = <T extends z.ZodType>(value: T) =>
  z.object({ at: At, value: value.nullable() }).strict();

export const MapMarksFile = z.object({
  v: z.literal(1),
  dev: DeviceId,
  sections: z.record(
    z.string(),
    z
      .object({
        status: Entry(SectionStatus).optional(),
        owner: Entry(Handle).optional(),
        priority: Entry(SectionPriority).optional(),
        linear: Entry(LinearIssueUrl).optional(),
        due: Entry(DueDate).optional(),
        color: Entry(SectionColor).optional(),
      })
      .strict(),
  ),
});
export type MapMarksFile = z.infer<typeof MapMarksFile>;

export type SectionMarks = {
  status?: SectionStatus;
  owner?: string;
  priority?: SectionPriority;
  /** The address of the issue it is linked to, in a task tracker. */
  issue?: string;
  /** When it's due, as `YYYY-MM-DD` (35.4). */
  due?: string;
  /** Its color on the map (36.3). */
  color?: SectionColor;
  /** Together ⇉ (38.18): the boxes under it run at once, each as a branch. */
  together?: "on";
  /** Ask me ✋ (38.18): a plan stops before this task for the person's Go. */
  ask?: "on";
};

/** Every mark a section can have, in the order they're kept. */
export const MARK_KEYS = [
  "status",
  "owner",
  "priority",
  "issue",
  "due",
  "color",
  "together",
  "ask",
] as const;
export type MarkKey = (typeof MARK_KEYS)[number];
/** The marks as the old files name them: a linked issue was `linear`, the only tracker then. */
const FILE_KEYS = ["status", "owner", "priority", "linear", "due", "color"] as const;

/** Each section's marks across devices' files: for each mark, the newest wins; null clears. */
export function mergeMarks(files: readonly MapMarksFile[]): Record<string, SectionMarks> {
  const newest = new Map<string, Partial<Record<MarkKey, { at: string; value: string | null }>>>();
  for (const f of files)
    for (const [id, e] of Object.entries(f.sections)) {
      const had = newest.get(id) ?? {};
      for (const fileKey of FILE_KEYS) {
        const entry = e[fileKey];
        const k = fileKey === "linear" ? "issue" : fileKey;
        const was = had[k];
        if (entry && (!was || was.at < entry.at)) had[k] = entry;
      }
      newest.set(id, had);
    }
  const out: Record<string, SectionMarks> = {};
  for (const [id, e] of newest) {
    const m: Record<string, string> = {};
    for (const k of MARK_KEYS) {
      const value = e[k]?.value;
      // 25% and 75% from progress in steps read as In progress, so every reader sees the five a tracker has.
      if (value)
        m[k] =
          k === "status" && (value === "quarter" || value === "three_quarters")
            ? "in_progress"
            : value;
    }
    if (Object.keys(m).length) out[id] = m;
  }
  return out;
}

/** How a due date reads on a box: "Apr 14", with the year when it isn't this one. */
export function dueLabel(due: string, today: Date = new Date()): string {
  const [y, m, d] = due.split("-").map(Number);
  if (!y || !m || !d) return due;
  const month = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ][m - 1];
  return y === today.getFullYear()
    ? `${month ?? ""} ${String(d)}`
    : `${month ?? ""} ${String(d)}, ${String(y)}`;
}

/** Whether a due date has passed: before today, on this Mac's calendar. */
export function overdue(due: string, today: Date = new Date()): boolean {
  const pad = (n: number) => String(n).padStart(2, "0");
  const t = `${String(today.getFullYear())}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  return due < t;
}
