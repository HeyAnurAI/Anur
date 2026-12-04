import type { ReactNode } from "react";
import type { PopPlace } from "../layout/map-popover.ts";
import { popClass } from "../layout/map-popover.ts";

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
  role: "group" | "toolbar" | "listbox";
  label?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`${popClass(place)} ${kind}`}
      role={role}
      aria-label={label}
      style={
        gap === undefined ? undefined : ({ "--pop-gap": `${String(gap)}px` } as React.CSSProperties)
      }
    >
      {children}
    </div>
  );
}
