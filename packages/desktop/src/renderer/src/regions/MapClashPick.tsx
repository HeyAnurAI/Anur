import { useState } from "react";
import type { Conflict } from "@anur/core";
import type { PopPlace } from "../layout/map-popover.ts";
import { MapPopover } from "./MapPopover.tsx";

type Keep = "ours" | "theirs" | "both";

/** A side's text as the picker shows it: its lines, without the blank ones around them. */
export const sideText = (text: string): string => text.replace(/^\s+|\s+$/g, "") || "(nothing)";

/** Which of a conflict's sides a choice keeps, for the preview: the other one fades. */
export const kept = (keep: Keep | null, side: "ours" | "theirs"): boolean =>
  keep === null || keep === "both" || keep === side;

/** "Conflict 2 of 3": this conflict's place among the doc's, by where it starts. */
export const clashPlace = (c: Conflict, all: readonly Conflict[]): string => {
  const at = all.findIndex((x) => x.from === c.from);
  return `Conflict ${String(at + 1)} of ${String(all.length)}`;
};

/**
 * A box's conflict on the map: both sides to read, a choice faded in on hover before it's
 * made, and a click to keep it (⌘Z brings it back). Next goes to the doc's next conflict.
 */
export function ClashPick({
  place,
  clash,
  all,
  writable,
  onKeep,
  onPage,
  onNext,
}: {
  /** Where it opens, by the map's one rule for pop-ups: inside the map, never past its edge. */
  place: PopPlace;
  clash: Conflict;
  all: readonly Conflict[];
  writable: boolean;
  onKeep: (keep: Keep) => void;
  onPage: (c: Conflict) => void;
  onNext: (c: Conflict) => void;
}) {
  const [hover, setHover] = useState<Keep | null>(null);
  const button = (keep: Keep, label: string) => (
    <button
      type="button"
      className="map-clash-keep"
      disabled={!writable}
      onPointerEnter={() => {
        setHover(keep);
      }}
      onPointerLeave={() => {
        setHover(null);
      }}
      onFocus={() => {
        setHover(keep);
      }}
      onBlur={() => {
        setHover(null);
      }}
      onClick={(e) => {
        e.stopPropagation();
        onKeep(keep);
      }}
    >
      {label}
    </button>
  );
  const side = (which: "ours" | "theirs", who: string, text: string, label: string) => (
    <div className={`map-clash-side${kept(hover, which) ? "" : " dropped"}`}>
      <span className="map-clash-who">{who}</span>
      <div className="map-clash-text">{sideText(text)}</div>
      {button(which, label)}
    </div>
  );
  return (
    <MapPopover
      place={place}
      kind="map-clash-pick"
      role="dialog"
      label="Conflict: pick what to keep"
    >
      {/* A press inside stays inside: the map under it doesn't pick or drag. */}
      <div
        className="map-clash-body"
        onPointerDown={(e) => {
          e.stopPropagation();
        }}
      >
        <span className="map-clash-head">Changed by you and a teammate</span>
        <div className="map-clash-sides">
          {side("ours", "Your version", clash.ours, "Keep yours")}
          {side("theirs", "Their version", clash.theirs, "Keep theirs")}
        </div>
        {button("both", "Keep both")}
        <div className="map-clash-foot">
          <span>{clashPlace(clash, all)}</span>
          <span>
            <button
              type="button"
              className="map-clash-link"
              onClick={(e) => {
                e.stopPropagation();
                onPage(clash);
              }}
            >
              Show on the page
            </button>
            {all.length > 1 ? (
              <button
                type="button"
                className="map-clash-link"
                onClick={(e) => {
                  e.stopPropagation();
                  onNext(clash);
                }}
              >
                Next →
              </button>
            ) : null}
          </span>
        </div>
      </div>
    </MapPopover>
  );
}
