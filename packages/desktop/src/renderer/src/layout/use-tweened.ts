import { useLayoutEffect, useRef, useState } from "react";

/**
 * Boxes as drawn: when the layout moves them, as when a section is added
 * above or Tidy runs, each slides to its new place over a moment instead of
 * jumping; lines are drawn from these, so they follow. While `instant` (a
 * drag, or the map first drawing) they go straight there.
 */
export function useTweened<B extends { id: string; x: number; y: number }>(
  target: readonly B[],
  instant: boolean,
  ms = 220,
): readonly B[] {
  const [shown, setShown] = useState(target);
  const now = useRef(shown);
  now.current = shown;
  const frame = useRef(0);
  useLayoutEffect(() => {
    cancelAnimationFrame(frame.current);
    const was = new Map(now.current.map((b) => [b.id, b]));
    const moves = target.some((b) => {
      const p = was.get(b.id);
      return p && (Math.abs(p.x - b.x) > 0.5 || Math.abs(p.y - b.y) > 0.5);
    });
    if (instant || !moves) {
      setShown(target);
      return;
    }
    const at = (e: number) =>
      target.map((b) => {
        const p = was.get(b.id);
        return p ? { ...b, x: p.x + (b.x - p.x) * e, y: p.y + (b.y - p.y) * e } : b;
      });
    setShown(at(0));
    const start = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / ms);
      setShown(k < 1 ? at(1 - (1 - k) ** 3) : target);
      if (k < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame.current);
    };
  }, [target, instant, ms]);
  return shown;
}
