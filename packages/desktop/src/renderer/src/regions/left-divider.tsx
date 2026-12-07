/**
 * The bar above a section of the left panel (Outline, Bookmarks), dragged up or down
 * to give it more or less of the panel; the files take the rest. Kept on this Mac.
 * Render it just before the section it sizes.
 */
import { useState } from "react";

const MIN = 56;
/** The most a section takes of the window's height, so the files always keep some. */
const MOST = 0.7;

const load = (key: string): number | null => {
  try {
    const n = Number(window.localStorage.getItem(key));
    return Number.isFinite(n) && n >= MIN ? n : null;
  } catch {
    return null;
  }
};

/** A section's height as dragged (null: its own until first dragged), and its divider. */
export function useLeftDivider(name: string) {
  const key = `anur.left-height.${name}`;
  const [height, setHeight] = useState<number | null>(() => load(key));
  const divider = (
    <div
      className="left-divider"
      role="separator"
      aria-orientation="horizontal"
      aria-label={`Resize ${name}`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        // The section right under the bar.
        const section = e.currentTarget.nextElementSibling;
        if (!section) return;
        const startY = e.clientY;
        const startH = section.getBoundingClientRect().height;
        const el = e.currentTarget;
        el.setPointerCapture(e.pointerId);
        document.body.classList.add("resizing-rows");
        el.classList.add("dragging");
        let last = startH;
        const move = (ev: PointerEvent) => {
          last = Math.round(
            Math.min(window.innerHeight * MOST, Math.max(MIN, startH + startY - ev.clientY)),
          );
          setHeight(last);
        };
        const up = () => {
          el.removeEventListener("pointermove", move);
          el.removeEventListener("pointerup", up);
          el.removeEventListener("pointercancel", up);
          document.body.classList.remove("resizing-rows");
          el.classList.remove("dragging");
          try {
            window.localStorage.setItem(key, String(last));
          } catch {
            // Not kept: the height holds until Anur restarts.
          }
        };
        el.addEventListener("pointermove", move);
        el.addEventListener("pointerup", up);
        el.addEventListener("pointercancel", up);
      }}
      onDoubleClick={() => {
        // Back to its own height.
        setHeight(null);
        try {
          window.localStorage.removeItem(key);
        } catch {
          // Nothing kept to clear.
        }
      }}
    />
  );
  return { height, divider };
}
