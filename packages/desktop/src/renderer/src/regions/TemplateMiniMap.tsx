/**
 * A template's first boxes as the map draws them: the title dark, each box a
 * pill in its branch's colour, named. On its card in the row and in All templates.
 */
import type { CSSProperties } from "react";
import { BRANCH_COLORS, tintStyle } from "../layout/box-tint.ts";

export function TemplateMiniMap({
  title,
  boxes,
  most,
}: {
  /** The dark title pill; left out where the card names it already. */
  title: string | null;
  boxes: readonly string[];
  /** The boxes shown; the rest are counted. */
  most: number;
}) {
  const shown = boxes.slice(0, most);
  return (
    <span className="mini-map" aria-hidden="true">
      {title ? <span className="mini-map-title">{title}</span> : null}
      {shown.length ? (
        <span className={`mini-map-boxes${title ? "" : " untitled"}`}>
          {shown.map((b, i) => (
            <span
              key={b}
              className="mini-map-pill"
              style={tintStyle(BRANCH_COLORS[i % BRANCH_COLORS.length] ?? "blue") as CSSProperties}
            >
              {b}
            </span>
          ))}
          {boxes.length > most ? (
            <span className="mini-map-more">+{boxes.length - most}</span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
