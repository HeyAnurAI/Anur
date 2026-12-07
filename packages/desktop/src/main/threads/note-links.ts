import path from "node:path";
import type { SectionNode } from "@anur/core";

/**
 * A note a chat made, linked from the chat's section by Anur rather than by
 * the agent (33.8): as Obsidian notes link, without the two turns the agent
 * spent finding the spot and writing the link (the first rule: never slower).
 */

/** A note's wiki name, as Obsidian writes it: its file name without ".md". */
export const noteName = (rel: string) => path.basename(rel).replace(/\.md$/i, "");

/**
 * The doc's text with a `[[note]]` line at the end of the section's own text
 * for each note not linked from it yet; the text as it was when there are none.
 */
export function withNoteLinks(
  text: string,
  section: SectionNode,
  notes: readonly string[],
): string {
  const own = text.slice(section.ownRange.from, section.ownRange.to);
  const esc = (n: string) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Linked already, by its name or a path ending in it, with or without ".md", a heading or an alias.
  const linked = (name: string) =>
    new RegExp(`\\[\\[(?:[^\\]|#]*/)?${esc(name)}(?:\\.md)?(?:[#|\\]])`, "i").test(own);
  const lines = notes
    .map(noteName)
    .filter((n) => !linked(n))
    .map((n) => `[[${n}]]`);
  if (lines.length === 0) return text;
  // After the section's last words, a blank line before, its gap to the next section kept.
  const body = own.replace(/\s+$/, "");
  const gap = own.slice(body.length);
  const at = section.ownRange.from + body.length;
  return `${text.slice(0, at)}\n\n${lines.join("\n")}${gap || "\n"}${text.slice(section.ownRange.to)}`;
}
