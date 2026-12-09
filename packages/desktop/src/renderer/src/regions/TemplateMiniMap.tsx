/**
 * A template's first boxes as the map draws them: the title dark, each box a
 * pill in its branch's colour. Named on hover and in All templates; colours
 * only on its card in the row.
 */
import { BRANCH_COLORS, tintStyle } from "../layout/box-tint.ts";

export function TemplateMiniMap({
  title,
  boxes,
  most,
  bare = false,
}: {
  /** The dark title pill; left out where the card names it already. */
  title: string | null;
  boxes: readonly string[];
  /** The boxes shown; the rest are counted. */
  most: number;
  /** Colours only: each pill as wide as its name would be, with no words. */
  bare?: boolean;
}) {
  const shown = boxes.slice(0, most);
  return (
    <span className={`mini-map${bare ? " bare" : ""}`} aria-hidden="true">
      {title ? <span className="mini-map-title">{bare ? null : title}</span> : null}
      {shown.length ? (
        <span className={`mini-map-boxes${title ? "" : " untitled"}`}>
          {shown.map((b, i) => (
            <span
              key={b}
              className="mini-map-pill"
              style={
                {
                  ...tintStyle(BRANCH_COLORS[i % BRANCH_COLORS.length] ?? "blue"),
                  ...(bare ? { width: `${String(Math.min(64, 18 + b.length * 2.4))}px` } : {}),
                }
              }
            >
              {bare ? null : b}
            </span>
          ))}
          {boxes.length > most && !bare ? (
            <span className="mini-map-more">+{boxes.length - most}</span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
