import path from "node:path";
import { buildSectionTree, type MeaningHit } from "@anur/core";
import type { FolderState } from "../../shared/ipc-contract.ts";
import { textOf } from "./search.ts";

/**
 * anur_search_sections (12.6): the sections whose own text has every word
 * asked for, across the folder's docs, each with its matching lines. Docs
 * still in iCloud are left out rather than downloaded; nothing outside the
 * folder is read.
 */
export type SectionHit = {
  doc: string;
  path: string[];
  lines: { line: number; text: string }[];
  /** When no section had every word: the words this one has. */
  has?: string[];
  /** The section's own text, from its heading to its first subheading. */
  body: string;
};

const MAX_SECTIONS = 20;

/** A word found where a word starts, so "renew" finds "renewal" but "sso" not "lesson". */
const startsOf = (words: readonly string[]) =>
  new Map(
    words.map((w) => [
      w,
      new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "u"),
    ]),
  );
const hasIn = (text: string, words: readonly string[], at: ReadonlyMap<string, RegExp>) =>
  words.filter((w) => at.get(w)?.test(text));
const MAX_LINES = 3;

export async function searchSections(
  folder: Pick<FolderState, "path" | "docs" | "offloaded">,
  query: string,
): Promise<{ hits: SectionHit[]; more: boolean; skipped: number; partial?: boolean }> {
  const words = [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))];
  if (words.length === 0) return { hits: [], more: false, skipped: 0 };
  const offloaded = new Set(folder.offloaded);
  const all = await scan(folder, words, offloaded, words.length);
  if (all.hits.length > 0 || words.length === 1) return { ...all, skipped: offloaded.size };
  // None has every word: the sections with the most of them, so a near miss still shows.
  const some = await scan(folder, words, offloaded, 1);
  const hits = some.hits
    .map((h, i) => ({ h, i }))
    .sort((a, b) => (b.h.has?.length ?? 0) - (a.h.has?.length ?? 0) || a.i - b.i)
    .slice(0, MAX_PARTIAL)
    .map(({ h }) => h);
  return { hits, more: some.hits.length > hits.length, skipped: offloaded.size, partial: true };
}

const MAX_PARTIAL = 10;

/** Sections whose own text has at least `least` of the words, each with its best lines. */
async function scan(
  folder: Pick<FolderState, "path" | "docs">,
  words: readonly string[],
  offloaded: ReadonlySet<string>,
  least: number,
): Promise<{ hits: SectionHit[]; more: boolean }> {
  const hits: SectionHit[] = [];
  const at = startsOf(words);
  const limit = least === words.length ? MAX_SECTIONS : Number.POSITIVE_INFINITY;
  for (const doc of folder.docs) {
    if (offloaded.has(doc)) continue;
    const text = await textOf(path.join(folder.path, doc));
    if (text === null) continue;
    const lower = text.toLowerCase();
    if (hasIn(lower, words, at).length < least) continue;
    const tree = buildSectionTree(text, { fileName: path.basename(doc) });
    for (const s of tree.sections) {
      const own = lower.slice(s.ownRange.from, s.ownRange.to);
      const has = hasIn(own, words, at);
      if (has.length < least) continue;
      if (hits.length >= limit) return { hits, more: true };
      const first = text.slice(0, s.ownRange.from).split("\n").length;
      const lines = text
        .slice(s.ownRange.from, s.ownRange.to)
        .split("\n")
        .map((t, i) => {
          const lower = t.trim().toLowerCase();
          return { line: first + i, text: t.trim(), has: hasIn(lower, words, at) };
        })
        .filter((l) => l.has.length > 0)
        // The lines with the most of the words, in reading order: a long section's answer is rarely its first mention.
        .sort((a, b) => b.has.length - a.has.length || a.line - b.line)
        .slice(0, MAX_LINES)
        .sort((a, b) => a.line - b.line)
        .map((l) => ({ line: l.line, text: around(l.text, l.has) }));
      const body = text.slice(s.ownRange.from, s.ownRange.to).trimEnd();
      hits.push({ doc, path: s.path, lines, body, ...(least < words.length ? { has } : {}) });
    }
  }
  return { hits, more: false };
}

const SHOWN = 160;
/** A long line shows whole sentences from the match's own, up to this many characters. */
const SENTENCES = 400;
const END = /[.!?]["')\]]*(?=\s|$)/g;

/**
 * A long line cut to whole sentences, from the one with the first match on:
 * a fact is often the sentence after the word asked for ("a necklace like
 * my sister's… which was $75" was cut before the price, 2026-12-05).
 */
export function around(text: string, words: readonly string[]): string {
  if (text.length <= SHOWN) return text;
  const lower = text.toLowerCase();
  const at = Math.min(...words.map((w) => lower.indexOf(w)).filter((i) => i >= 0));
  // The match's sentence starts after the last sentence end before it, past the space.
  const end = [...text.slice(0, at).matchAll(END)].at(-1);
  const after = end ? end.index + end[0].length : 0;
  const from = after + (text.length - after - text.slice(after).trimStart().length);
  if (at - from > SENTENCES - 60) {
    // One long sentence: the part around the match, as before.
    const f = Math.min(at - 60, text.length - SENTENCES);
    return `…${text.slice(f, f + SENTENCES)}${f + SENTENCES < text.length ? "…" : ""}`;
  }
  let to = Math.min(text.length, from + SENTENCES);
  if (to < text.length) {
    const ends = [...text.slice(from, to).matchAll(END)]
      .map((m) => from + m.index + m[0].length)
      .filter((e) => e > at);
    to = ends.at(-1) ?? to;
  }
  return `${from > 0 ? "…" : ""}${text.slice(from, to)}${to < text.length ? "…" : ""}`;
}

/** Hits this short in all come whole, so nothing is left to read. */
export const WHOLE_SMALL = 6000;
/** With whole asked for: whole hits up to this many characters, the rest as lines. */
export const WHOLE_MAX = 60_000;

/** How many hits, in order, come whole: all when short or asked for, up to the cap. */
function wholeCount(hits: readonly SectionHit[], whole: boolean): number {
  const total = hits.reduce((n, h) => n + h.body.length, 0);
  if (!whole && total > WHOLE_SMALL) return 0;
  let used = 0;
  let n = 0;
  for (const h of hits) {
    if (used + h.body.length > WHOLE_MAX && n > 0) break;
    used += h.body.length;
    n++;
  }
  return n;
}

/** The hits as the tool's answer: doc and heading path, then each matching line or the whole text; then any close in meaning. */
export function sectionHitsText(
  query: string,
  found: { hits: SectionHit[]; more: boolean; skipped: number; partial?: boolean },
  close: readonly MeaningHit[] = [],
  whole = false,
): string {
  const iCloud = found.skipped
    ? `${String(found.skipped)} docs still in iCloud weren't searched.`
    : null;
  const out: string[] = [];
  const n = found.hits.length;
  const full = wholeCount(found.hits, whole);
  if (n === 0) out.push(`No section has every word of "${query}".`);
  else if (full > 0) {
    const rest = n - full;
    out.push(
      `${found.partial ? `No section has every word of "${query}". The ${String(n)} with the most of them` : `${found.more ? `The first ${String(n)}` : String(n)} section${n === 1 ? "" : "s"} with every word of "${query}"`}, ${rest > 0 ? `the first ${String(full)} in full and the rest by their matching lines (read those with anur_read_section)` : n === 1 ? "in full" : "each in full"}:`,
    );
    found.hits.forEach((h, i) => {
      out.push(`- ${h.doc} > ${h.path.join(" > ")}${h.has ? ` (has: ${h.has.join(", ")})` : ""}`);
      if (i < full) out.push("", h.body, "");
      else for (const l of h.lines) out.push(`  ${String(l.line)}: ${l.text}`);
    });
  } else {
    out.push(
      found.partial
        ? `No section has every word of "${query}". The ${String(n)} with the most of them, each with the words it has: read every one that could hold the answer with anur_read_section, several in one call.`
        : `${found.more ? `The first ${String(n)}` : String(n)} section${n === 1 ? "" : "s"} with every word of "${query}"${n > 1 ? ": read every one that could hold the answer with anur_read_section, several in one call, since a later one may update an earlier one" : " (read it with anur_read_section)"}:`,
    );
    for (const h of found.hits) {
      out.push(`- ${h.doc} > ${h.path.join(" > ")}${h.has ? ` (has: ${h.has.join(", ")})` : ""}`);
      for (const l of h.lines) out.push(`  ${String(l.line)}: ${l.text}`);
    }
  }
  if (close.length > 0) {
    out.push(
      `${String(close.length)} more close in meaning, without those words: read any that could hold the answer with anur_read_section.`,
    );
    for (const h of close) {
      out.push(`- ${h.doc} > ${h.path.join(" > ")}`);
      const shown = firstLine(h.text);
      if (shown) out.push(`  ${String(h.line + shown.at)}: ${shown.text}`);
    }
  }
  if (iCloud) out.push(iCloud);
  return out.join(n === 0 && close.length === 0 ? " " : "\n");
}

/** A piece's first line that isn't its heading, cut to fit. */
function firstLine(text: string): { at: number; text: string } | null {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => l.trim() && !/^#{1,6}\s/.test(l.trim()));
  const line = lines[at]?.trim();
  if (at < 0 || !line) return null;
  return { at, text: line.length > SHOWN ? `${line.slice(0, SHOWN)}…` : line };
}
