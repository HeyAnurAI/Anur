import { sectionText } from "../sections/bullets.ts";
import type { SectionTree } from "../sections/tree.ts";

/**
 * What a new issue says, for any tracker: where the box sits on its map, its
 * own text, its parent's own text, and the way back to it in Anur. Not the
 * context an agent gets (the whole doc, its links): an issue is read by a
 * team in their tracker, so it carries the box's branch only, and stays short.
 * Written once, when the issue is made; after that it's the tracker's.
 */

/** The most an issue's description holds, links included. */
export const DESCRIPTION_MAX = 1500;

const cut = (s: string, max: number): string => {
  const t = s.trim();
  if (t.length <= max) return t;
  if (max <= 1) return "";
  // At a word, with an ellipsis, never mid-link: the text before the last space that fits.
  const room = t.slice(0, max - 1);
  const at = room.lastIndexOf(" ");
  return `${(at > max / 2 ? room.slice(0, at) : room).trimEnd()}…`;
};

export function issueDescription(
  text: string,
  tree: SectionTree,
  index: number,
  link: string | null,
  max = DESCRIPTION_MAX,
): string {
  const s = tree.sections[index];
  if (!s) return "";
  const where = s.path.join(" › ");
  const back = link ? `[Open in Anur](${link})` : "";
  const own = sectionText(text, tree, s).trim();
  const p = s.parent !== null && s.parent > 0 ? tree.sections[s.parent] : undefined;
  const above = p ? sectionText(text, tree, p).trim() : "";
  const fixed = [`_${where}_`, back].filter(Boolean).join("\n\n").length;
  // The box's own text first; its parent's gets what's left, as a quote under the parent's name.
  let room = Math.max(0, max - fixed - 8);
  const ownCut = cut(own, Math.min(own.length, room));
  room -= ownCut.length;
  const label = p ? `**${p.path.at(-1) ?? ""}**` : "";
  const quoteOf = (budget: number) => {
    const a = above && budget > label.length + 40 ? cut(above, budget - label.length - 6) : "";
    return a ? [label, ...a.split("\n").map((l) => `> ${l}`)].join("\n") : "";
  };
  const join = (q: string) => [`_${where}_`, ownCut, q, back].filter(Boolean).join("\n\n");
  // Each quoted line costs its "> ": shrink the quote until the whole fits, or leave it out.
  let budget = room;
  for (let tries = 0; tries < 4; tries++) {
    const out = join(quoteOf(budget));
    if (out.length <= max) return out;
    budget -= out.length - max + 10;
  }
  const bare = join("");
  return bare.length <= max ? bare : cut(bare, max);
}
