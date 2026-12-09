import type { TrackerPriority, TrackerStatus } from "@anur/core";

/**
 * A linked heading's fields as the map holds them, and its issue's in the
 * same terms: status, owner (the space's person key), priority, due date and
 * title. Which side changed is told by the last values both agreed on, kept
 * per issue: the side that moved since then wins, and when both did, the
 * tracker does. With nothing agreed yet (a link from before, or a Mac that
 * never synced it), an empty side takes the other's, never the reverse, so
 * a sync can't clear an owner just because the issue has none.
 */
export type MapPriority = "one-thing" | "high" | "medium" | "low";
export type Fields = {
  status: TrackerStatus | null;
  owner: string | null;
  priority: MapPriority | null;
  due: string | null;
  title: string;
  /** The issue of the closest linked task above it on the map, by number: its parent issue. */
  parent: string | null;
};
export type FieldName = keyof Fields;
export const FIELD_NAMES: readonly FieldName[] = [
  "status",
  "owner",
  "priority",
  "due",
  "title",
  "parent",
];
/** Fields only the map sends: the tracker's own never rewrite a heading or move a box. */
const MAP_ONLY: readonly FieldName[] = ["title", "parent"];

export const mapOnly = (k: FieldName): boolean => MAP_ONLY.includes(k);

export const toTrackerPriority = (p: MapPriority | null): TrackerPriority | null =>
  p === "one-thing" ? "urgent" : p;
export const toMapPriority = (p: TrackerPriority | null | undefined): MapPriority | null =>
  p === "urgent" ? "one-thing" : (p ?? null);

export type Merged = {
  /** What goes to the tracker. */
  push: Partial<Fields>;
  /** What goes into the heading; never the title or the parent, which the map owns. */
  write: Partial<Omit<Fields, "title" | "parent">>;
  /** What both sides hold once these land. */
  agreed: Fields;
};

/**
 * The three-way merge for one issue. `fields` are those both sides carry
 * (a tracker that can't change a field leaves it out, and it isn't touched).
 */
export function merge(
  map: Fields,
  tracker: Fields,
  base: Fields | undefined,
  fields: readonly FieldName[],
): Merged {
  const push: Partial<Fields> = {};
  const write: Partial<Omit<Fields, "title" | "parent">> = {};
  const agreed: Fields = { ...tracker, title: map.title, parent: map.parent };
  const set = <K extends FieldName>(k: K, v: Fields[K]) => {
    agreed[k] = v;
  };
  for (const k of fields) {
    const m = map[k];
    const t = tracker[k];
    if (m === t) {
      set(k, m);
      continue;
    }
    const b = base?.[k];
    const mapMoved = base ? m !== b : false;
    const trackerMoved = base ? t !== b : false;
    if (k === "title") {
      // Only a rename on the map goes over; a rename in the tracker shows on its card and
      // never renames the heading. So the agreed title is the heading's, whatever happens.
      if (base && m !== base.title && m) push.title = m;
      continue;
    }
    if (k === "parent") {
      // A box moved on the map moves its issue; an issue nested in the tracker by hand stays
      // so until the map moves it. With nothing agreed, only an issue with no parent takes one.
      // A record from before parents were kept has none: that's nothing agreed, not "no parent".
      const was = (base as Partial<Fields> | undefined)?.parent;
      if (was !== undefined ? m !== was : t === null && m !== null) push.parent = map.parent;
      continue;
    }
    const takeMap = base ? mapMoved && !trackerMoved : k !== "status" && t === null && m !== null;
    if (takeMap) {
      (push as Record<string, unknown>)[k] = m;
      set(k, m);
    } else {
      (write as Record<string, unknown>)[k] = t;
      set(k, t);
    }
  }
  return { push, write, agreed };
}
