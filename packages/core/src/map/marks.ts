import { z } from "zod";
import { DeviceId } from "../ids.ts";

/**
 * A section's status and its owner (map marks), kept by section ID in
 * `docs/<doc>/marks/<device>.json` so agents, and later Linear, can read them.
 * Status and owner change apart: for each, the newest entry on any device wins.
 */
export const SECTION_STATUSES = ["in_progress", "pending", "blocked", "cancelled", "done"] as const;
export const SectionStatus = z.enum(SECTION_STATUSES);
export type SectionStatus = z.infer<typeof SectionStatus>;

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
    z.object({ status: Entry(SectionStatus).optional(), owner: Entry(Handle).optional() }).strict(),
  ),
});
export type MapMarksFile = z.infer<typeof MapMarksFile>;

export type SectionMarks = { status?: SectionStatus; owner?: string };

/** Each section's marks across devices' files: the newest status and the newest owner win; null clears. */
export function mergeMarks(files: readonly MapMarksFile[]): Record<string, SectionMarks> {
  const newest = new Map<
    string,
    {
      status?: { at: string; value: SectionStatus | null };
      owner?: { at: string; value: string | null };
    }
  >();
  for (const f of files)
    for (const [id, e] of Object.entries(f.sections)) {
      const had = newest.get(id) ?? {};
      if (e.status && (!had.status || had.status.at < e.status.at)) had.status = e.status;
      if (e.owner && (!had.owner || had.owner.at < e.owner.at)) had.owner = e.owner;
      newest.set(id, had);
    }
  const out: Record<string, SectionMarks> = {};
  for (const [id, e] of newest) {
    const m: SectionMarks = {};
    if (e.status?.value) m.status = e.status.value;
    if (e.owner?.value) m.owner = e.owner.value;
    if (m.status || m.owner) out[id] = m;
  }
  return out;
}
