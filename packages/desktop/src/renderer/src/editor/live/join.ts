import { mergeOutside, type Kept } from "../outside.ts";

/**
 * Joining a page that teammates already have open (live typing,
 * docs/live-typing.md). The room's text is what they see now; this Mac's page
 * may be behind it, or hold changes they don't have yet.
 */
export type Join =
  /** The same text: nothing to do. */
  | { kind: "level" }
  /** Put `text` on the page and in the room; `kept` is typing of this Mac's that the room's version replaced. */
  | { kind: "take"; text: string; kept?: Kept }
  /** Nothing to tell this Mac's own changes from the room's by: stay off live typing. */
  | { kind: "hold" };

/**
 * `base` is the text both grew from: the page as it was when this Mac lost
 * its line, or the copy git last shared with the team. With it the two are
 * merged as a change made outside Anur is (`mergeOutside`): changes on
 * different lines are both kept, and on the same lines the room's are, with
 * this Mac's set aside.
 */
export function joinStep(a: { room: string; mine: string; base: string | null }): Join {
  if (a.room === a.mine) return { kind: "level" };
  if (a.base === null) return { kind: "hold" };
  const merged = mergeOutside(a.base, a.mine, a.room);
  return { kind: "take", text: merged.text, ...(merged.kept ? { kept: merged.kept } : {}) };
}
