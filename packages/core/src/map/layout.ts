import { z } from "zod";
import { DeviceId } from "../ids.ts";

/**
 * The map's layout (task 7; Data Model, "The map"): a mind map, the title in
 * the middle and its sections branching to both sides.
 *
 * Box sizes come from the text, never from the screen, so fonts and zoom
 * can't move a box, and the same tree always gives the same picture. A box
 * a person drags keeps its place, kept in `docs/<doc>/layout/<device>.json`
 * by section ID; the layout places every box, and the page draws a moved
 * one where it was put.
 */

export type MapNode = {
  id: string;
  /** null for the root, the doc's title. */
  parent: string | null;
  w: number;
  h: number;
  /**
   * Where lines meet it, down from its centre: 0 for a box, whose lines meet
   * its middle; a text heading's underline runs along its foot.
   */
  line?: number;
  /**
   * How much nearer its parent it sits than its column's edge, with all under it: a chat's
   * name is text with no pill, and the full gap read as a long empty line (2026-12-12).
   */
  closer?: number;
};

export type Placed = {
  id: string;
  /** The box's centre, in map units. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** 0 for the title; 1 right of it, -1 left. */
  side: -1 | 0 | 1;
};

/** A box's size from its heading and second line, as the map draws them. */
export function boxSize(heading: string, firstLine: string): { w: number; h: number } {
  // Names at 13px semibold, about 7.4px a letter, with 12px of padding a side.
  const longest = Math.max(heading.length, Math.min(firstLine.length, 24));
  const w = Math.max(110, Math.min(260, Math.round(longest * 7.4 + 26)));
  const perLine = Math.floor((w - 26) / 7.4);
  const headingLines = Math.max(1, Math.ceil(heading.length / perLine));
  const bodyLines = firstLine ? Math.min(2, Math.ceil(firstLine.length / perLine)) : 0;
  return { w, h: 14 + headingLines * 20 + bodyLines * 20 + (bodyLines ? 4 : 0) };
}

/**
 * Between a box and the column of its children, in the mind map: room for the
 * fold circle and the + on the box's line, then a short bend (2026-11-24,
 * closer to EdrawMind's spacing; it was 72).
 */
const GAP_DEPTH = 52;
/** Between stacked siblings, in the mind map (2026-11-24, as EdrawMind's; it was 18). */
const GAP_STACK = 8;
/** Between siblings when either has children, so one branch never sits on the next (2026-12-02). */
const GAP_BRANCH = 20;

/**
 * The sides the title's children keep in the next mind map (30.35): each its
 * own, else the side its boxes had before. A section made by Use takes the
 * side its choices were on, so the map doesn't swap round under the person.
 * `seen` is every box's side in the last mind map.
 */
export function keptSides(
  nodes: readonly MapNode[],
  seen: ReadonlyMap<string, -1 | 1>,
): Map<string, -1 | 1> {
  const root = nodes.find((n) => n.parent === null);
  const kids = new Map<string, string[]>();
  for (const n of nodes) {
    if (n.parent === null) continue;
    const list = kids.get(n.parent) ?? [];
    list.push(n.id);
    kids.set(n.parent, list);
  }
  /** The side the first box seen before under `id` had, nearest first. */
  const inherited = (id: string): -1 | 1 | undefined => {
    const queue = [...(kids.get(id) ?? [])];
    for (let k = 0; k < queue.length; k++) {
      const at = queue[k] ?? "";
      const side = seen.get(at);
      if (side) return side;
      queue.push(...(kids.get(at) ?? []));
    }
    return undefined;
  };
  const out = new Map<string, -1 | 1>();
  if (!root || seen.size === 0) return out;
  for (const id of kids.get(root.id) ?? []) {
    const side = seen.get(id) ?? inherited(id);
    if (side) out.set(id, side);
  }
  return out;
}

/**
 * The mind map (mock 8): the title in the middle, its sections branching to
 * the right and the left, each box's children stacked beside it, further
 * out. The title's sections read clockwise, as in XMind: the right side top
 * down, then the left side bottom up. Lines run from a box's side to its
 * children's.
 */
export function mindLayout(
  nodes: readonly MapNode[],
  /** Sides the title's children had before: they keep them, so adding a box moves no other. */
  kept: ReadonlyMap<string, -1 | 1> = new Map(),
): Map<string, Placed> {
  const children = new Map<string, MapNode[]>();
  for (const n of nodes) {
    if (n.parent === null) continue;
    const list = children.get(n.parent) ?? [];
    list.push(n);
    children.set(n.parent, list);
  }
  const root = nodes.find((n) => n.parent === null);
  const placed = new Map<string, Placed>();
  if (!root) return placed;

  // A subtree's height: its box, or its children stacked, whichever is taller.
  const height = new Map<string, number>();
  const hasKids = (n: MapNode) => (children.get(n.id)?.length ?? 0) > 0;
  /** The gap above the `i`th of `kids`: wider where it or the one before is a branch. */
  const gapAbove = (kids: readonly MapNode[], i: number) => {
    const prev = kids[i - 1];
    const k = kids[i];
    if (!prev || !k) return 0;
    return hasKids(prev) || hasKids(k) ? GAP_BRANCH : GAP_STACK;
  };
  const stack = (kids: readonly MapNode[]) =>
    kids.reduce((sum, k, i) => sum + (height.get(k.id) ?? k.h) + gapAbove(kids, i), 0);
  /** How far a column of `kids` sits off its parent's middle: it is placed by their lines, not their middles. */
  const offset = (n: MapNode, kids: readonly MapNode[]) =>
    kids.length ? (n.line ?? 0) - kids.reduce((sum, k) => sum + (k.line ?? 0), 0) / kids.length : 0;
  const measure = (n: MapNode): void => {
    const kids = children.get(n.id) ?? [];
    for (const k of kids) measure(k);
    // Room for the column on both sides of the box's middle, so a shifted one never reaches a neighbour.
    height.set(n.id, Math.max(n.h, stack(kids) + 2 * Math.abs(offset(n, kids))));
  };
  measure(root);

  /** Place `n` beside its parent: its inner edge at `edge`, centred on `cy`. */
  const place = (n: MapNode, side: -1 | 1, edge: number, cy: number) => {
    const cx = edge - side * (n.closer ?? 0) + (side * n.w) / 2;
    placed.set(n.id, { id: n.id, x: cx, y: cy, w: n.w, h: n.h, side });
    column(
      children.get(n.id) ?? [],
      side,
      cx + (side * n.w) / 2 + side * GAP_DEPTH,
      cy + (n.line ?? 0),
    );
  };
  /**
   * A parent's children, stacked about the height its line leaves at, `at`:
   * by where their own lines meet them, so a box's one text child sits with
   * its underline level with the box's line and the line between runs straight.
   */
  const column = (kids: readonly MapNode[], side: -1 | 1, edge: number, at: number) => {
    const lines = kids.reduce((sum, k) => sum + (k.line ?? 0), 0) / Math.max(1, kids.length);
    let top = at - lines - stack(kids) / 2;
    kids.forEach((k, i) => {
      top += gapAbove(kids, i);
      const h = height.get(k.id) ?? k.h;
      place(k, side, edge, top + h / 2);
      top += h;
    });
  };

  placed.set(root.id, { id: root.id, x: 0, y: 0, w: root.w, h: root.h, side: 0 });
  const kids = children.get(root.id) ?? [];
  // Read clockwise, as in XMind: the right side top down, then the left side
  // bottom up. With few sides kept, the page is cut in two where the sides'
  // heights come closest, its start on the right; with two or more, each side
  // gets at least one (2026-11-28: filling the right to half put a two-section
  // map all on the right when the first was the smaller). Otherwise each keeps its side,
  // and a new one takes the side of the one before it on the page, so nothing
  // changes side on its own. Fewer than half known means the map lost track
  // of them: following the one before would put them all on one side.
  const sideOf = new Map<string, -1 | 1>();
  if (kids.filter((k) => kept.has(k.id)).length * 2 < kids.length) {
    // A tie keeps more on the right.
    let cut = kids.length;
    let best = Infinity;
    for (let k = kids.length - 1; k >= 1; k--) {
      const gap = Math.abs(stack(kids.slice(0, k)) - stack(kids.slice(k)));
      if (gap < best) {
        best = gap;
        cut = k;
      }
    }
    kids.forEach((k, i) => sideOf.set(k.id, i < cut ? 1 : -1));
  } else {
    let before: -1 | 1 = 1;
    for (const k of kids) {
      before = kept.get(k.id) ?? before;
      sideOf.set(k.id, before);
    }
  }
  const right = kids.filter((k) => sideOf.get(k.id) === 1);
  const left = kids.filter((k) => sideOf.get(k.id) === -1).reverse();
  column(right, 1, root.w / 2 + GAP_DEPTH, 0);
  column(left, -1, -root.w / 2 - GAP_DEPTH, 0);
  return placed;
}

/**
 * `docs/<doc>/layout/<device>.offsets.json`: how far people moved boxes from
 * where the layout puts them, by box ID, in map units. Shared: for each box
 * the newest entry on any device wins, and a cleared one (Tidy) puts the box
 * back in the layout. Each device writes only its own file, so Git never
 * merges two people's edits to one.
 */
const At = z.iso.datetime({ precision: 3 });
export const MapOffsetsFile = z.object({
  v: z.literal(2),
  dev: DeviceId,
  boxes: z.record(
    z.string(),
    z.union([
      z.object({ at: At, x: z.number(), y: z.number() }).strict(),
      z.object({ at: At, cleared: z.literal(true) }).strict(),
    ]),
  ),
});
export type MapOffsetsFile = z.infer<typeof MapOffsetsFile>;

/** Each box's offset across devices' files: the newest entry wins; a cleared one leaves none. */
export function mergeOffsets(
  files: readonly MapOffsetsFile[],
): Record<string, { x: number; y: number }> {
  const newest = new Map<string, MapOffsetsFile["boxes"][string]>();
  for (const f of files)
    for (const [id, e] of Object.entries(f.boxes)) {
      const had = newest.get(id);
      if (!had || had.at < e.at) newest.set(id, e);
    }
  const out: Record<string, { x: number; y: number }> = {};
  for (const [id, e] of newest) if ("x" in e) out[id] = { x: e.x, y: e.y };
  return out;
}
