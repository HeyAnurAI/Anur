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
  const named = BULLET_LINE.exec(nl < 0 ? text : text.slice(0, nl))?.[5];
  if (named === undefined || named.replace(/\s+/g, " ").trim() !== name) return text;
  const rest = nl < 0 ? [] : text.slice(nl + 1).split("\n");
  const pad = Math.min(
    ...rest.filter((l) => l.trim()).map((l) => /^[ \t]*/.exec(l)?.[0].length ?? 0),
  );
  return rest.map((l) => l.slice(Math.min(pad, l.length - l.trimStart().length))).join("\n");
};
