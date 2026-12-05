import path from "node:path";
import { buildSectionTree } from "@anur/core";
import type { FolderState } from "../../shared/ipc-contract.ts";
import { textOf } from "./search.ts";

/**
 * anur_search_sections (12.6): the sections whose own text has every word
 * asked for, across the folder's docs, each with its matching lines. Docs
 * still in iCloud are left out rather than downloaded; nothing outside the
 * folder is read.
 */
export type SectionHit = { doc: string; path: string[]; lines: { line: number; text: string }[] };

const MAX_SECTIONS = 20;
const MAX_LINES = 3;

export async function searchSections(
  folder: Pick<FolderState, "path" | "docs" | "offloaded">,
  query: string,
): Promise<{ hits: SectionHit[]; more: boolean; skipped: number }> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return { hits: [], more: false, skipped: 0 };
  const offloaded = new Set(folder.offloaded);
  const hits: SectionHit[] = [];
  for (const doc of folder.docs) {
    if (offloaded.has(doc)) continue;
    const text = await textOf(path.join(folder.path, doc));
    if (text === null) continue;
    const lower = text.toLowerCase();
    if (!words.every((w) => lower.includes(w))) continue;
    const tree = buildSectionTree(text, { fileName: path.basename(doc) });
    for (const s of tree.sections) {
      const own = lower.slice(s.ownRange.from, s.ownRange.to);
      if (!words.every((w) => own.includes(w))) continue;
      if (hits.length >= MAX_SECTIONS) return { hits, more: true, skipped: offloaded.size };
      const first = text.slice(0, s.ownRange.from).split("\n").length;
      const lines = text
        .slice(s.ownRange.from, s.ownRange.to)
        .split("\n")
        .map((t, i) => {
          const lower = t.trim().toLowerCase();
          return { line: first + i, text: t.trim(), has: words.filter((w) => lower.includes(w)) };
        })
        .filter((l) => l.has.length > 0)
        // The lines with the most of the words, in reading order: a long section's answer is rarely its first mention.
        .sort((a, b) => b.has.length - a.has.length || a.line - b.line)
        .slice(0, MAX_LINES)
        .sort((a, b) => a.line - b.line)
        .map((l) => ({ line: l.line, text: around(l.text, l.has) }));
      hits.push({ doc, path: s.path, lines });
    }
  }
  return { hits, more: false, skipped: offloaded.size };
}

const SHOWN = 160;

/** A long line cut to the part around its first match, so the word asked for shows. */
export function around(text: string, words: readonly string[]): string {
  if (text.length <= SHOWN) return text;
  const lower = text.toLowerCase();
  const at = Math.min(...words.map((w) => lower.indexOf(w)).filter((i) => i >= 0));
  const from = at < SHOWN - 40 ? 0 : Math.min(at - 60, text.length - SHOWN);
  const to = from + SHOWN;
  return `${from > 0 ? "…" : ""}${text.slice(from, to)}${to < text.length ? "…" : ""}`;
}

/** The hits as the tool's answer: doc and heading path, then each matching line. */
export function sectionHitsText(
  query: string,
  found: { hits: SectionHit[]; more: boolean; skipped: number },
): string {
  if (found.hits.length === 0)
    return `No section has every word of "${query}".${found.skipped ? ` ${String(found.skipped)} docs still in iCloud weren't searched.` : ""}`;
  const out = [
    `${found.more ? `The first ${String(found.hits.length)}` : String(found.hits.length)} section${found.hits.length === 1 ? "" : "s"} with every word of "${query}"${found.hits.length > 1 ? ": read every one that could hold the answer with anur_read_section, since a later one may update an earlier one" : " (read it with anur_read_section)"}:`,
  ];
  for (const h of found.hits) {
    out.push(`- ${h.doc} > ${h.path.join(" > ")}`);
    for (const l of h.lines) out.push(`  ${String(l.line)}: ${l.text}`);
  }
  if (found.skipped) out.push(`${String(found.skipped)} docs still in iCloud weren't searched.`);
  return out.join("\n");
}
