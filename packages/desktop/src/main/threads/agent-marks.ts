import {
  DueDate,
  SECTION_COLORS,
  isHexColor,
  SECTION_PRIORITIES,
  SECTION_STATUSES,
  type SectionColor,
  type SectionPriority,
  type SectionStatus,
} from "@anur/core";

/**
 * Sections' marks from an agent (status, owner, priority, due date, color), read the same way
 * for a thread's agent and the person's own terminal.
 */

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** One section's marks from an agent, as Style sets them on the map: one left out stays, null clears it. */
export type AgentMark = {
  section: string;
  status?: SectionStatus | null;
  owner?: string | null;
  priority?: SectionPriority | null;
  /** When it's due, `YYYY-MM-DD` (35.4). */
  due?: string | null;
  /** Its color on the map (36.3). */
  color?: SectionColor | null;
};

/**
 * The marks an agent gave, checked before anything is written: a list, one
 * row a section, or one section's own, as the tool took them before the list.
 */
export function marksFrom(args: Record<string, unknown>): AgentMark[] | { error: string } {
  const rows: unknown[] = Array.isArray(args.marks)
    ? args.marks
    : args.section !== undefined
      ? [args]
      : [];
  if (rows.length === 0)
    return {
      error:
        "Give the marks: one row a section, with its status, owner, priority, due date or color.",
    };
  const out: AgentMark[] = [];
  for (const row of rows) {
    const r = (row ?? {}) as Record<string, unknown>;
    const section = str(r.section);
    if (!section) return { error: "Say which section each mark is for." };
    const status =
      r.status === null || r.status === "none"
        ? null
        : SECTION_STATUSES.find((x) => x === r.status);
    if (r.status !== undefined && status === undefined)
      return { error: `Status is one of none, ${SECTION_STATUSES.join(", ")}.` };
    const priority =
      r.priority === null || r.priority === "none"
        ? null
        : SECTION_PRIORITIES.find((x) => x === r.priority);
    if (r.priority !== undefined && priority === undefined)
      return { error: `Priority is one of none, ${SECTION_PRIORITIES.join(", ")}.` };
    const due =
      r.due === null || r.due === "none" || r.due === ""
        ? null
        : DueDate.safeParse(r.due).success
          ? (r.due as string)
          : undefined;
    if (r.due !== undefined && due === undefined)
      return { error: `A due date is written YYYY-MM-DD, such as 2027-04-14, or none.` };
    const color =
      r.color === null || r.color === "none"
        ? null
        : (SECTION_COLORS.find((x) => x === r.color) ??
          (typeof r.color === "string" && isHexColor(r.color.toLowerCase())
            ? (r.color.toLowerCase() as SectionColor)
            : undefined));
    if (r.color !== undefined && color === undefined)
      return { error: `Color is one of none, ${SECTION_COLORS.join(", ")}, or #rrggbb.` };
    if (
      status === undefined &&
      r.owner === undefined &&
      priority === undefined &&
      due === undefined &&
      color === undefined
    )
      return {
        error: `Say a status, an owner, a priority, a due date or a color for "${section}".`,
      };
    out.push({
      section,
      ...(status !== undefined ? { status } : {}),
      ...(r.owner !== undefined ? { owner: str(r.owner) } : {}),
      ...(priority !== undefined ? { priority } : {}),
      ...(due !== undefined ? { due } : {}),
      ...(color !== undefined ? { color } : {}),
    });
  }
  return out;
}

/** What was marked, and which sections weren't found, for the agent to read. */
export function markedReport(
  rel: string,
  marks: AgentMark[],
  at: (string[] | null)[],
): { done: string; missing: string } {
  const done = at.flatMap((p) => (p ? [`"${p.join(" > ")}"`] : []));
  const missing = marks.flatMap((m, i) => (at[i] ? [] : [`"${m.section}"`]));
  return {
    done: done.length ? `Marked ${done.join(", ")} in ${rel}.` : "",
    missing: missing.length
      ? `There's no section ${missing.join(", ")} in ${rel}, or it's the title.`
      : "",
  };
}
