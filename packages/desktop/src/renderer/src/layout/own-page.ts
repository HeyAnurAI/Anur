import { isBullet, renderBranch, type SectionTree } from "@anur/core";
import type { Edit, Refused } from "./section-branch.ts";

/**
 * A branch moved to its own page: what goes under the new doc's title, and the
 * edit that leaves its heading here with only a link to that doc under it.
 * The new doc's title is the branch's top box, so its boxes move up a level.
 */
export function ownPage(
  text: string,
  tree: SectionTree,
  index: number,
  /** The new doc's name, without `.md`: the link here points to it. */
  name: string,
): { body: string; edit: Edit } | Refused {
  const s = tree.sections[index];
  if (!s) return { refused: "That box is gone" };
  if (index === 0) return { refused: "The title is the whole doc already" };
  if (!s.headingRange || isBullet(s)) return { refused: "Only a heading can be its own page" };
  if (s.children.length === 0) return { refused: "Nothing is under it to move" };
  // Its own text and every box under it, at the new doc's levels, without its heading:
  // the new doc's title takes that place.
  const whole = renderBranch(text, tree, index, 1);
  const nl = whole.indexOf("\n");
  const body = `${(nl < 0 ? "" : whole.slice(nl + 1)).trim()}\n`;
  const from = s.headingRange.to;
  const to = s.subtreeRange.to;
  const tail = to < text.length ? "\n\n" : "\n";
  return { body, edit: { from, to, insert: `\n\n[[${name}]]${tail}` } };
}
