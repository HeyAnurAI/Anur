import { trimChars } from "../text/trim.ts";

/**
 * A finding that only says again what a decision or finding in its chat
 * already says (2026-12-11: in an hour's chat, two of twelve findings restated
 * a decision kept in the same turn, and each asked the person to keep it).
 */

/** Words that carry no meaning of their own here. */
const FILLER = new Set(
  (
    "a an and are as at be by for from go goes in into is it its of on or so the their them " +
    "then there these this to via was were will with not no out than that only also each every"
  ).split(" "),
);

/** A word's plain form, enough to match "links" with "link" and "downloads" with "download". */
const stem = (w: string) => w.replace(/(ies)$/, "y").replace(/(?<=[a-z]{3})s$/, "");

/** The words that carry a text's meaning, in their plain form. */
export function meaningWords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9.@]+/)
      .map((w) => trimChars(w, ".", "."))
      .filter((w) => w && !FILLER.has(w))
      .map(stem),
  );
}

/** How much of an earlier statement a new claim says again, to repeat it. */
const REPEATS = 0.75;

/**
 * The earlier decision or finding a new claim only says again, or null. It
 * repeats one when it holds at least three quarters of that one's meaning
 * words, and at least three of them, so a shared name alone never counts.
 */
export function findingRepeats(claim: string, earlier: readonly string[]): string | null {
  const said = meaningWords(claim);
  for (const e of earlier) {
    const words = [...meaningWords(e)];
    const shared = words.filter((w) => said.has(w)).length;
    if (shared >= 3 && shared / words.length >= REPEATS) return e;
  }
  return null;
}
