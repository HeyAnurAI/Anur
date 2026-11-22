/**
 * A section dragged between its siblings in their column moves there in the
 * page too. The title's sections read clockwise, the left side bottom up, so
 * there "above" is later on the page; dropped among those on the other side,
 * one changes sides.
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

/** Where it goes on the page, and the side it moves to, if it changes sides. */
export type Drop = { before: number | null; after: number | null; side?: -1 | 1 };

/**
 * Where section `id`, its centre moved to `y` and `x`, lands among its
 * siblings; null when it crossed none, or was dropped away from their column:
 * that's a free move, and the box stays where it was put. Boxes are placed by
 * their centres.
 */
export function dropSlot(boxes: readonly B[], id: string, y: number, x?: number): Drop | null {
  const me = boxes.find((b) => b.id === id);
  if (!me || me.kind !== "section" || me.parent === null) return null;
  const parent = boxes.find((b) => b.id === me.parent);
  const titleLevel = parent?.side === 0;
  // The title's sections may cross to the other side; deeper ones stay on theirs.
  const side: -1 | 1 =
    parent?.side === 0 && x !== undefined ? (x < parent.x ? -1 : 1) : me.side === -1 ? -1 : 1;
  const kin = boxes.filter((b) => b.kind === "section" && b.id !== id && b.parent === me.parent);
  const others = kin.filter((b) => b.side === side).sort((a, b) => a.y - b.y);
  const above = (at: number) => others.filter((b) => b.y <= at);
  const crossed = side !== me.side;
  if (!crossed) {
    const was = above(me.y);
    const now = above(y);
    if (now.length === was.length && now.every((b, i) => b.id === was[i]?.id)) return null;
  }
  const prev = above(y).at(-1) ?? null;
  const next = others[above(y).length] ?? null;
  const by = next ?? prev;
  if (!by) {
    // The other side has none yet: the right is the page's start, the left its end.
    if (!crossed || kin.length === 0) return null;
    const byIndex = [...kin].sort((a, b) => a.index - b.index);
    return side === 1
      ? { before: byIndex[0]?.index ?? null, after: null, side }
      : { before: null, after: byIndex.at(-1)?.index ?? null, side };
  }
  if (x !== undefined && Math.abs(x - by.x) >= (me.w + by.w) / 2) return null;
  const reversed = titleLevel && side === -1;
  const place = reversed
    ? { before: prev?.index ?? null, after: prev ? null : (next?.index ?? null) }
    : { before: next?.index ?? null, after: next ? null : (prev?.index ?? null) };
  return crossed ? { ...place, side } : place;
}

/**
 * Dropped between another parent's children (30.47): that parent, where on its
 * page it goes, where its dashed copy shows, and how far its children part to
 * make room (by box ID; what hangs off them follows). Null when not near any
 * other parent's column of children.
 */
export type Among = {
  parent: string;
  place: { before: number | null; after: number | null };
  side?: -1 | 1;
  at: { x: number; y: number };
  part: Record<string, number>;
};

const GAP = 18;

export function dropAmong(boxes: readonly B[], id: string, y: number, x: number): Among | null {
  const me = boxes.find((b) => b.id === id);
  if (!me || me.kind !== "section" || me.parent === null) return null;
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const inBranch = (b: B) => {
    for (let at: B | undefined = b; at; at = at.parent ? byId.get(at.parent) : undefined)
      if (at.id === id) return true;
    return false;
  };
  // Among its own siblings, that's a reorder (dropSlot), however near another column.
  const own = boxes.filter(
    (b) => b.kind === "section" && b.parent === me.parent && (me.side === 0 || b.side === me.side),
  );
  const top = Math.min(...own.map((b) => b.y - b.h / 2));
  const bottom = Math.max(...own.map((b) => b.y + b.h / 2));
  if (y >= top && y <= bottom && Math.abs(x - me.x) < me.w) return null;
  let best: Among | null = null;
  let bestOff = Infinity;
  for (const p of boxes) {
    if (p.kind !== "section" || p.id === me.parent || inBranch(p)) continue;
    const side: -1 | 1 = p.side === 0 ? (x < p.x ? -1 : 1) : p.side === -1 ? -1 : 1;
    const kids = boxes
      .filter(
        (b) =>
          b.kind === "section" &&
          b.parent === p.id &&
          b.id !== id &&
          (p.side !== 0 || b.side === side),
      )
      .sort((a, b) => a.y - b.y);
    const first = kids[0];
    const last = kids.at(-1);
    if (!first || !last) continue;
    if (y < first.y - (first.h + me.h) / 2 - GAP || y > last.y + (last.h + me.h) / 2 + GAP)
      continue;
    const prev = kids.filter((b) => b.y <= y).at(-1) ?? null;
    const next = kids[kids.filter((b) => b.y <= y).length] ?? null;
    const by = next ?? prev;
    if (!by) continue;
    const off = Math.abs(x - by.x);
    if (off >= (me.w + by.w) / 2 || bestOff <= off) continue;
    const reversed = p.side === 0 && side === -1;
    const place = reversed
      ? { before: prev?.index ?? null, after: prev ? null : (next?.index ?? null) }
      : { before: next?.index ?? null, after: next ? null : (prev?.index ?? null) };
    const part: Record<string, number> = {};
    let at: { x: number; y: number };
    if (prev && next) {
      const room = next.y - next.h / 2 - (prev.y + prev.h / 2);
      const d = Math.max(0, (me.h + 2 * GAP - room) / 2);
      for (const k of kids) part[k.id] = k.y <= y ? -d : d;
      at = { x: by.x, y: (prev.y + next.y) / 2 };
    } else if (prev) at = { x: prev.x, y: prev.y + prev.h / 2 + GAP + me.h / 2 };
    else at = { x: by.x, y: by.y - by.h / 2 - GAP - me.h / 2 };
    best = { parent: p.id, place, at, part, ...(p.side === 0 ? { side } : {}) };
    bestOff = off;
  }
  return best;
}
