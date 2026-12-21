/**
 * Where a dragged section would land. A drag is free: the box goes where it is
 * put and stays, unless it is let go on something that can take it, which is
 * only ever a thing the person can see under it (Harshit, 2026-12-08: the
 * nearest box within 120 px used to claim every drag). Onto a section, over
 * its middle, it goes under it, after what is there; just above or below one,
 * within its width, it goes beside it, in that place, which is how a place
 * among a box's children is picked. Once a section is taking it, it keeps it
 * until the drag leaves that box, and the title takes it anywhere on its box.
 */
type B = {
  id: string;
  kind: string;
  index: number;
  parent: string | null;
  side: number;
  x: number;
  y: number;
  w: number;
  h: number;
};

export type Landing = {
  /** The box it goes under, ringed while the marker shows. */
  parent: string;
  /** Dropped onto that box, not beside one of its children. */
  onto: boolean;
  /** Where among that box's children, as the page orders them; null: last. */
  place: { before: number | null; after: number | null } | null;
  /** The side it takes, when it lands under the title. */
  side?: -1 | 1;
  /**
   * The green marker, by its middle: a thin slot between or after the
   * children there, or a box the dragged one's size beside a box with none.
   */
  mark: { x: number; y: number; w: number; h: number; slot: boolean };
};

/** How far above or below a section still counts as beside it: about half a row. */
const NEAR = 14;
/** How far past a section's ends, across, still counts. */
const EDGE = 12;
/** How much of the held box must sit over a section, across, to count as lined up with it. */
const LAP = 24;
const SLOT_W = 96;
const SLOT_H = 16;
/** From a slot to the box it sits after, when nothing is on its other side. */
const SLOT_GAP = 7;
/** From a box to the first child's place beside it. */
const CHILD_GAP = 40;

/**
 * Where section `id` lands with the pointer at (`px`, `py`), in the map's own
 * units, at zoom `z`; null when it is over nothing that takes it, or nothing would change.
 * `held` is where the same drag was landing a moment ago, and `mx` the held
 * box's own middle across: a wide box held by its end is beside what it covers.
 */
export function landingAt(
  boxes: readonly B[],
  id: string,
  px: number,
  py: number,
  z = 1,
  held: Landing | null = null,
  mx = px,
): Landing | null {
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const me = byId.get(id);
  if (!me || me.kind !== "section" || me.parent === null) return null;
  const under = (b: B, top: string) => {
    for (let at: B | undefined = b; at; at = at.parent ? byId.get(at.parent) : undefined)
      if (at.id === top) return true;
    return false;
  };
  const others = boxes.filter((b) => !under(b, id));
  const sections = others.filter((b) => b.kind === "section");
  // Onto a section: over the box, in its middle band. Anywhere else near it is beside it.
  // The title has no beside, and a box already taking it keeps it: all of the box counts.
  const whole = (n: B) => n.parent === null || (held?.onto === true && held.parent === n.id);
  const onto = (n: B) =>
    Math.abs(px - n.x) <= n.w / 2 && Math.abs(py - n.y) <= (whole(n) ? n.h / 2 : n.h / 4);
  const beside = (n: B) => n.parent !== null && !onto(n);
  // Zoomed out, the bands keep their size on screen.
  const near = NEAR / Math.min(1, z);
  const edge = EDGE / Math.min(1, z);
  let target: B | null = null;
  let gap = Infinity;
  for (const n of sections) {
    // Already under this one: dropped onto it, nothing changes; beside it, it may go there.
    if (n.id === me.parent && onto(n)) return null;
    const lap = Math.min(mx + me.w / 2, n.x + n.w / 2) - Math.max(mx - me.w / 2, n.x - n.w / 2);
    const across = lap >= LAP ? 0 : Math.max(0, Math.abs(px - n.x) - n.w / 2);
    const down = Math.max(0, Math.abs(py - n.y) - n.h / 2);
    // Between two boxes of a column, however far apart they sit, is between them.
    const kin = sections.filter(
      (b) => b !== n && b.parent === n.parent && b.side === n.side && n.parent !== null,
    );
    const toward = py < n.y ? kin.filter((b) => b.y < n.y) : kin.filter((b) => b.y > n.y);
    const next = toward.sort((a, b) => Math.abs(a.y - n.y) - Math.abs(b.y - n.y))[0];
    const room = next ? Math.abs(next.y - n.y) - (next.h + n.h) / 2 : 0;
    if (across > edge || down > Math.max(near, room)) continue;
    const off = Math.hypot(across, down);
    if (off < gap) {
      gap = off;
      target = n;
    }
  }
  if (!target) return null;
  // The title takes a section only dropped onto it; near it is nowhere.
  if (target.parent === null && !onto(target)) return null;
  const column = (parent: B, side: number) =>
    sections
      .filter((b) => b.parent === parent.id && (parent.side !== 0 || b.side === side))
      .sort((a, b) => a.y - b.y);
  // The slot lines up with the near edge of the box it sits by, toward the parent.
  const slotX = (by: B, side: number, w: number) =>
    side < 0 ? by.x + by.w / 2 - w / 2 : by.x - by.w / 2 + w / 2;

  if (beside(target)) {
    const parent = target.parent ? byId.get(target.parent) : undefined;
    if (!parent) return null;
    const side: -1 | 1 = target.side < 0 ? -1 : 1;
    const col = column(parent, side);
    const at = col.indexOf(target);
    const above = py < target.y;
    // The boxes above and below the slot, on screen.
    const prev = above ? (col[at - 1] ?? null) : target;
    const next = above ? target : (col[at + 1] ?? null);
    // Its own place already: nothing would change.
    if (me.parent === parent.id && (parent.side !== 0 || me.side === side)) {
      const mine = [...col, me].sort((a, b) => a.y - b.y);
      const i = mine.indexOf(me);
      if ((mine[i - 1] ?? null) === prev && (mine[i + 1] ?? null) === next) return null;
    }
    // The title's left side reads bottom up, so above on screen is later on the page.
    const reversed = parent.side === 0 && side === -1;
    const first = reversed ? prev : next;
    const last = reversed ? next : prev;
    const place = first
      ? { before: first.index, after: null }
      : { before: null, after: last?.index ?? null };
    const room = prev && next ? next.y - next.h / 2 - (prev.y + prev.h / 2) : Infinity;
    const h = Math.min(SLOT_H, Math.max(2, room - 2));
    const w = Math.max(SLOT_W, target.w);
    const y =
      prev && next
        ? (prev.y + prev.h / 2 + next.y - next.h / 2) / 2
        : above
          ? target.y - target.h / 2 - SLOT_GAP - h / 2
          : target.y + target.h / 2 + SLOT_GAP + h / 2;
    return {
      parent: parent.id,
      onto: false,
      place,
      ...(parent.side === 0 ? { side } : {}),
      mark: { x: slotX(target, side, w), y, w, h, slot: true },
    };
  }

  const onTitle = target.side === 0;
  const side: -1 | 1 = onTitle ? (px < target.x ? -1 : 1) : target.side < 0 ? -1 : 1;
  const kids = column(target, side);
  const last = kids.at(-1);
  if (!last) {
    // The title's other side has them all: the right is the page's start, the left its end.
    const kin = sections.filter((b) => b.parent === target.id).sort((a, b) => a.index - b.index);
    const place =
      onTitle && kin.length
        ? side === 1
          ? { before: kin[0]?.index ?? null, after: null }
          : { before: null, after: kin.at(-1)?.index ?? null }
        : null;
    return {
      parent: target.id,
      onto: true,
      place,
      ...(onTitle ? { side } : {}),
      mark: {
        x: target.x + side * (target.w / 2 + CHILD_GAP + me.w / 2),
        y: target.y,
        w: me.w,
        h: me.h,
        slot: false,
      },
    };
  }
  // After everything that's there: below the last child and all that hangs off the children.
  const branch = others.filter((b) => kids.some((k) => under(b, k.id)));
  const bottom = Math.max(...branch.map((b) => b.y + b.h / 2));
  const w = Math.max(SLOT_W, last.w);
  const x = slotX(last, side, w);
  // What sits below in the slot's way: the slot shrinks to fit above it.
  const below = others
    .filter(
      (b) =>
        !branch.includes(b) &&
        b.x + b.w / 2 > x - w / 2 &&
        b.x - b.w / 2 < x + w / 2 &&
        b.y - b.h / 2 >= bottom,
    )
    .map((b) => b.y - b.h / 2);
  const room = Math.min(Infinity, ...below) - bottom;
  const h = Math.min(SLOT_H, Math.max(2, room - 2));
  const y = bottom + Math.min(SLOT_GAP, Math.max(0, (room - h) / 2)) + h / 2;
  // On the title's left, the bottom of the column is the earliest on the page.
  const place = !onTitle
    ? null
    : side === 1
      ? { before: null, after: last.index }
      : { before: last.index, after: null };
  return {
    parent: target.id,
    onto: true,
    place,
    ...(onTitle ? { side } : {}),
    mark: { x, y, w, h, slot: true },
  };
}
