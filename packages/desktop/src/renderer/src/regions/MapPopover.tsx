import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { PopPlace } from "../layout/map-popover.ts";
import { popClass, slideIn } from "../layout/map-popover.ts";

/**
 * Every pop-up on the map (Keep · Drop, Done, the `/` list) opens through this,
 * so all of them follow one placement rule (layout/map-popover.ts). What's in it
 * keeps its own look: `kind` names that ("map-acts", "map-run-offer").
 */
export function MapPopover({
  place,
  kind,
  gap,
  role,
  label,
  children,
}: {
  place: PopPlace;
  kind: string;
  /** Room between the thing and a pop-up beside it, past what sits there (a box's +). */
  gap?: number;
  role: "group" | "toolbar" | "listbox" | "dialog";
  label?: string;
  children: ReactNode;
}) {
  const el = useRef<HTMLDivElement>(null);
  // Beside a thing near the map's edge: slid in on its row, just enough to show whole.
  useLayoutEffect(() => {
    const e = el.current;
    if (!e) return;
    const fit = () => {
      e.style.setProperty("--pop-shift", "0px");
      const map = e.closest(".map")?.getBoundingClientRect();
      const r = e.getBoundingClientRect();
      if (!map || r.width === 0) return;
      // Drawn inside the zoomed map: a screen pixel is 1/zoom of the pop-up's own.
      const zoom = r.width / (e.offsetWidth || r.width);
      const shift = slideIn(r, map) / zoom;
      if (shift) e.style.setProperty("--pop-shift", `${String(Math.round(shift))}px`);
    };
    fit();
    // A bar shown only on hover has no size when drawn: measured again once it shows.
    const seen = new ResizeObserver(fit);
    seen.observe(e);
    return () => {
      seen.disconnect();
    };
  });
  return (
    <div
      ref={el}
      className={`${popClass(place)} ${kind}`}
      role={role}
      aria-label={label}
      style={
        {
          ...(gap === undefined ? {} : { "--pop-gap": `${String(gap)}px` }),
        } as React.CSSProperties
      }
    >
      {children}
    </div>
  );
}
