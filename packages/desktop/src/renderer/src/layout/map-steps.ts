import type { Box } from "./map-boxes.ts";

/**
 * The map's last steps, for a bug report: each change to the drawn boxes, with
 * the boxes it moved, added or removed, before and after. Kept in memory per doc
 * and thrown away unless the person reports a bug.
 */
export type BoxAt = {
  id: string;
  kind: Box["kind"];
  name: string;
  parent: string | null;
  side: number;
  x: number;
  y: number;
  w: number;
  h: number;
};
export type MapStep = {
  at: string;
  /** What the person did, as the map named it; "changed" for an edit from elsewhere. */
  action: string;
  before: BoxAt[];
  after: BoxAt[];
};

const KEEP = 30;
const steps = new Map<string, MapStep[]>();
const last = new Map<string, Map<string, BoxAt>>();
let pending: string | null = null;

/** Names the next change to the map, as a person's action. */
export function noteAction(action: string): void {
  pending = action;
}

const at = (b: Box): BoxAt => ({
  id: b.id,
  kind: b.kind,
  name: b.heading.slice(0, 80),
  parent: b.parent,
  side: b.side,
  x: Math.round(b.x),
  y: Math.round(b.y),
  w: Math.round(b.w),
  h: Math.round(b.h),
});
const same = (a: BoxAt, b: BoxAt) =>
  a.parent === b.parent && a.x === b.x && a.y === b.y && a.w === b.w && a.side === b.side;

/** The map was drawn: if any box differs from last time, that's a step. */
export function recordLayout(doc: string, boxes: readonly Box[], now = new Date()): void {
  const next = new Map(boxes.map((b) => [b.id, at(b)]));
  const was = last.get(doc);
  last.set(doc, next);
  if (!was) return;
  const before: BoxAt[] = [];
  const after: BoxAt[] = [];
  for (const [id, b] of next) {
    const old = was.get(id);
    if (!old || !same(old, b)) {
      if (old) before.push(old);
      after.push(b);
    }
  }
  for (const [id, old] of was) if (!next.has(id)) before.push(old);
  if (before.length === 0 && after.length === 0) return;
  const list = steps.get(doc) ?? [];
  list.push({ at: now.toISOString(), action: pending ?? "changed", before, after });
  pending = null;
  steps.set(doc, list.slice(-KEEP));
}

/** The doc's last steps, oldest first. */
export const stepsOf = (doc: string): MapStep[] => steps.get(doc) ?? [];

/** Every box as the map last drew it. */
export const layoutOf = (doc: string): BoxAt[] => [...(last.get(doc)?.values() ?? [])];
