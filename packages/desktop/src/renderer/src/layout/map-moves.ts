/**
 * How far each box is moved from where the layout puts it: its own offset
 * plus every parent's, so a dragged section carries its subsections, threads
 * and choices, and a dragged choice what hangs off it. A drag in progress
 * adds to the box being dragged.
 */
export function offsetsOf(
  boxes: readonly { id: string; parent?: string | null }[],
  moved: Readonly<Record<string, { x: number; y: number }>>,
  drag: { id: string; dx: number; dy: number } | null,
): Map<string, { dx: number; dy: number }> {
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const out = new Map<string, { dx: number; dy: number }>();
  for (const b of boxes) {
    let dx = 0;
    let dy = 0;
    for (let at: (typeof boxes)[number] | undefined = b; at;) {
      const m = moved[at.id];
      if (m) {
        dx += m.x;
        dy += m.y;
      }
      if (drag?.id === at.id) {
        dx += drag.dx;
        dy += drag.dy;
      }
      at = at.parent ? byId.get(at.parent) : undefined;
    }
    if (dx !== 0 || dy !== 0) out.set(b.id, { dx, dy });
  }
  return out;
}
