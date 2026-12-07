/**
 * Several sections picked together on the map (as Living Map does it): a box
 * dragged out on empty map picks every section it touches, and what is picked
 * moves and is deleted together.
 */
type B = {
  id: string;
  kind: string;
  index: number;
  parent: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
};

/** The sections the selection box touches, by id: never the title, which stays where it is. */
export function touched(
  boxes: readonly B[],
  box: { x0: number; y0: number; x1: number; y1: number },
): string[] {
  const left = Math.min(box.x0, box.x1);
  const right = Math.max(box.x0, box.x1);
  const top = Math.min(box.y0, box.y1);
  const bottom = Math.max(box.y0, box.y1);
  return boxes
    .filter(
      (b) =>
        b.kind === "section" &&
        b.parent !== null &&
        b.x + b.w / 2 >= left &&
        b.x - b.w / 2 <= right &&
        b.y + b.h / 2 >= top &&
        b.y - b.h / 2 <= bottom,
    )
    .map((b) => b.id);
}

/**
 * The sections a Shift-click picks, from the one picked first to the one
 * clicked, as in Finder: between two sections under one box, those beside
 * them; else every section the page has between them. Never the title.
 */
export function between(boxes: readonly B[], from: string, to: string): string[] {
  const a = boxes.find((b) => b.id === from);
  const z = boxes.find((b) => b.id === to);
  if (!a || !z) return z ? [z.id] : [];
  const lo = Math.min(a.index, z.index);
  const hi = Math.max(a.index, z.index);
  return boxes
    .filter(
      (b) =>
        b.kind === "section" &&
        b.parent !== null &&
        b.index >= lo &&
        b.index <= hi &&
        (a.parent !== z.parent || b.parent === a.parent),
    )
    .sort((x, y) => x.index - y.index)
    .map((b) => b.id);
}

/** Every box at or under one of `ids`: each section goes with all under it. */
export function branches(boxes: readonly B[], ids: Iterable<string>): Set<string> {
  const tops = new Set(ids);
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const out = new Set<string>();
  for (const b of boxes)
    for (let at: B | undefined = b; at; at = at.parent ? byId.get(at.parent) : undefined)
      if (tops.has(at.id)) {
        out.add(b.id);
        break;
      }
  return out;
}

/**
 * Of the sections picked, those not under another picked one, as the page
 * orders them: moving or deleting these takes the rest with them.
 */
export function tops<T extends B>(boxes: readonly T[], ids: ReadonlySet<string>): T[] {
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const under = (b: T) => {
    // The title is never one of them, whatever was picked.
    for (let at = b.parent ? byId.get(b.parent) : undefined; at;)
      if (ids.has(at.id) && at.parent !== null) return true;
      else at = at.parent ? byId.get(at.parent) : undefined;
    return false;
  };
  return boxes
    .filter((b) => ids.has(b.id) && b.kind === "section" && b.parent !== null && !under(b))
    .sort((a, b) => a.index - b.index);
}

/**
 * The box to pick once the sections `gone` are deleted: the section just below
 * them among those beside them (on their side of the title), else the one just
 * above, else the box they were under. So deleting down a list stays in the
 * list, as in a doc, and only the last one left hands over to its parent.
 */
export function pickAfter<T extends B & { side?: number }>(
  boxes: readonly T[],
  gone: readonly string[],
): T | null {
  const first = boxes.find((b) => b.id === gone[0]);
  if (!first?.parent) return null;
  const parent = boxes.find((b) => b.id === first.parent) ?? null;
  const out = branches(boxes, gone);
  const theirs = boxes.filter((b) => gone.includes(b.id) && b.parent === first.parent);
  const top = Math.min(...theirs.map((b) => b.y));
  const bottom = Math.max(...theirs.map((b) => b.y));
  const beside = boxes.filter(
    (b) =>
      b.kind === "section" &&
      b.parent === first.parent &&
      !out.has(b.id) &&
      // Under the title, only its own side: the other side is the far end of the map.
      (parent?.parent !== null || b.side === first.side),
  );
  const below = beside.filter((b) => b.y > bottom).sort((a, b) => a.y - b.y)[0];
  const above = beside.filter((b) => b.y < top).sort((a, b) => b.y - a.y)[0];
  return below ?? above ?? parent;
}
