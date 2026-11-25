import { z } from "zod";
import { DeviceId } from "../ids.ts";

/**
 * A section's map marks, kept by section ID in `docs/<doc>/marks/<device>.json`
 * so agents, and later Linear, can read them: its status, its owner and its
 * priority, as on Living Map. Each mark changes apart: for each, the newest entry on any device wins.
 */
/**
 * Progress as EdrawMind draws it, then two that aren't progress. `pending` is
 * Start (not begun), `quarter` 25%, `in_progress` 50%, `three_quarters` 75%,
 * `done` the check; the names stay as they were so marks already kept read the same.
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

const At = z.iso.datetime({ precision: 3 });
/** A person by their handle, as `people/` names them. */
const Handle = z.string().min(1).max(80);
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
      })
      .strict(),
  ),
});
export type MapMarksFile = z.infer<typeof MapMarksFile>;

export type SectionMarks = {
  status?: SectionStatus;
  owner?: string;
  priority?: SectionPriority;
};

/** Every mark a section can have, in the order they're kept. */
export const MARK_KEYS = ["status", "owner", "priority"] as const;
export type MarkKey = (typeof MARK_KEYS)[number];

/** Each section's marks across devices' files: for each mark, the newest wins; null clears. */
export function mergeMarks(files: readonly MapMarksFile[]): Record<string, SectionMarks> {
  const newest = new Map<string, Partial<Record<MarkKey, { at: string; value: string | null }>>>();
  for (const f of files)
    for (const [id, e] of Object.entries(f.sections)) {
      const had = newest.get(id) ?? {};
      for (const k of MARK_KEYS) {
        const entry = e[k];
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
      if (value) m[k] = value;
    }
    if (Object.keys(m).length) out[id] = m;
  }
  return out;
}
