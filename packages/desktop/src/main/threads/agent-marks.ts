import {
  DueDate,
  issueKey,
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
  /**
   * Its issue in the space's task tracker: "new" makes one in the space's
   * team, an address links that issue, null unlinks. A task's only.
   */
  issue?: string | null;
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
    const issue =
      r.issue === null || r.issue === "none" || r.issue === ""
        ? null
        : r.issue === "new" ||
            (typeof r.issue === "string" && /^https:\/\//.test(r.issue) && issueKey(r.issue))
          ? r.issue
          : undefined;
    if (r.issue !== undefined && issue === undefined)
      return {
        error: `Issue is new, none, or the issue's address, such as https://linear.app/…/issue/PIC-12/….`,
      };
    if (
      status === undefined &&
      r.owner === undefined &&
      priority === undefined &&
      due === undefined &&
      color === undefined &&
      issue === undefined
    )
      return {
        error: `Say a status, an owner, a priority, a due date, a color or an issue for "${section}".`,
      };
    out.push({
      section,
      ...(status !== undefined ? { status } : {}),
      ...(r.owner !== undefined ? { owner: str(r.owner) } : {}),
      ...(priority !== undefined ? { priority } : {}),
      ...(due !== undefined ? { due } : {}),
      ...(color !== undefined ? { color } : {}),
      ...(issue !== undefined ? { issue } : {}),
    });
  }
  return out;
}

/** What was marked, and which sections weren't found, for the agent to read. */
export function markedReport(
  rel: string,
  marks: AgentMark[],
  at: (string[] | null)[],
  /** Why a mark wasn't set, beside a null; beside a mark that was, what came of it ("its new issue is PIC-9"). */
  why: readonly (string | null | undefined)[] = [],
): { done: string; missing: string } {
  const done = at.flatMap((p, i) =>
    p ? [`"${p.join(" > ")}"${why[i] ? ` (${why[i] ?? ""})` : ""}`] : [],
  );
  const missing = marks.flatMap((m, i) => (at[i] || why[i] ? [] : [`"${m.section}"`]));
  const said = marks.flatMap((m, i) => (!at[i] && why[i] ? [`"${m.section}": ${why[i]}`] : []));
  return {
    done: done.length ? `Marked ${done.join(", ")} in ${rel}.` : "",
    missing: [
      missing.length
        ? `There's no section ${missing.join(", ")} in ${rel}, or it's the title.`
        : "",
      ...said,
    ]
      .filter(Boolean)
      .join(" "),
  };
}
