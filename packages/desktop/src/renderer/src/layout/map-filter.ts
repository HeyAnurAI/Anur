import type { Marks } from "./marks.tsx";

/**
 * The map's View: what a person asked to see, by mark. Boxes that don't match
 * fade; nothing is hidden and nothing moves, so the map stays the one they know
 * (Harshit, 2026-12-08: fade first, hide only if fading doesn't work). It is this
 * person's view of this doc, kept on this Mac or browser, never in the doc.
 *
 * Within a mark, any of the picked values matches; across marks, all must. A
 * mark with nothing picked asks for nothing.
 */
export type MapFilter = {
  /** Priorities to show; "none" is a task with no priority. */
  priority: readonly string[];
  /** Owners to show, by person key; "none" is a task nobody has. */
  owner: readonly string[];
  /** Statuses to show. */
  status: readonly string[];
};

export const NO_FILTER: MapFilter = { priority: [], owner: [], status: [] };

/** The value picked for "none of them": a task with no priority, or nobody's. */
export const NONE = "none";

/** Whether anything is picked: then only the matching tasks stand, and all else fades. */
export function filtering(f: MapFilter): boolean {
  return f.priority.length + f.owner.length + f.status.length > 0;
}

/** How many marks the filter asks about, for the count on View's icon. */
export function filterCount(f: MapFilter): number {
  return Number(f.priority.length > 0) + Number(f.owner.length > 0) + Number(f.status.length > 0);
}

/**
 * Whether a box with these marks is what the filter asks to see. Only a task (a
 * box with a status) can match a pick of priority, owner or status: a plain
 * section carries none of them, so it fades and the tasks asked for stand out.
 */
export function shownBy(f: MapFilter, marks: Marks | undefined): boolean {
  if (!filtering(f)) return true;
  const m = marks ?? {};
  if (!m.status) return false;
  const has = (want: readonly string[], value: string | undefined | null) =>
    want.length === 0 || want.includes(value ?? NONE);
  return has(f.priority, m.priority) && has(f.owner, m.owner) && has(f.status, m.status);
}

/** A mark's value picked or unpicked in the filter. */
export function toggled(
  f: MapFilter,
  mark: "priority" | "owner" | "status",
  value: string,
): MapFilter {
  const was = f[mark];
  return { ...f, [mark]: was.includes(value) ? was.filter((v) => v !== value) : [...was, value] };
}

/** A filter read back from where it's kept: anything that isn't one is no filter. */
export function filterFrom(kept: unknown): MapFilter {
  if (!kept || typeof kept !== "object") return NO_FILTER;
  const k = kept as Record<string, unknown>;
  const list = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  return {
    priority: list(k.priority),
    owner: list(k.owner),
    status: list(k.status),
  };
}

/**
 * The tasks the filter shows, as View lists them: in the page's order, each under
 * the first-level box it sits in, so a row says where on the map it lives. A row is
 * its box, not a copy: it is drawn from the box and acts through the box's own handlers.
 */
export function byBranch<T extends { branch: string }>(
  rows: readonly T[],
): { branch: string; rows: T[] }[] {
  const out: { branch: string; rows: T[] }[] = [];
  for (const row of rows) {
    const last = out.at(-1);
    if (last?.branch === row.branch) last.rows.push(row);
    else out.push({ branch: row.branch, rows: [row] });
  }
  return out;
}
