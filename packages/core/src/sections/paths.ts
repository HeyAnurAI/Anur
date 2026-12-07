import { splitMarks } from "./heading-marks.ts";
import { BULLET_LINE } from "./tree.ts";

/** Two heading paths name the same section; a missing one never matches. */
export const samePath = (
  a: readonly string[] | null | undefined,
  b: readonly string[] | null | undefined,
): boolean => !!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * A section's text without its own heading line. With its `name`, a bullet's
 * first line goes too, and what was set in behind its mark comes flush left.
 */
export const withoutHeading = (text: string, name?: string): string => {
  const out = text.replace(/^#{1,6}[ \t].*\n?/, "");
  if (out !== text || name === undefined) return out;
  const nl = text.indexOf("\n");
  const m = BULLET_LINE.exec((nl < 0 ? text : text.slice(0, nl)).replace(/\r$/, ""));
  if (!m || splitMarks((m[5] ?? "").replace(/\s+/g, " ").trim()).words !== name) return text;
  // As far in as the bullet's own text starts: its space, its mark, the space after.
  const pad = (m[1] ?? "").length + 2;
  return (nl < 0 ? [] : text.slice(nl + 1).split("\n"))
    .map((l) => l.slice(Math.min(pad, l.length - l.trimStart().length)))
    .join("\n");
};
