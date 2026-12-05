import { buildSectionTree } from "../sections/tree.ts";

/**
 * Search by meaning, the part with no model and no disk: a doc cut into the
 * pieces that get embedded, and the sections ranked by their closest piece.
 * The model and the index live in the desktop's meaning process.
 */

/** One piece of a section's own text, with the line it starts on. */
export type MeaningPiece = { path: string[]; line: number; text: string };

/** About 300 tokens: well inside a small embedding model's 512. */
export const PIECE_CHARS = 1200;

/** Each section's own text, in paragraphs packed up to PIECE_CHARS; a longer paragraph is cut. */
export function meaningPieces(text: string, fileName: string): MeaningPiece[] {
  const out: MeaningPiece[] = [];
  const lineAt = (at: number) => text.slice(0, at).split("\n").length;
  for (const s of buildSectionTree(text, { fileName }).sections) {
    // Paragraphs as [from, to) in the doc, so a piece is the doc's own text and its line exact.
    const paras: [number, number][] = [];
    const blank = /\n[ \t]*\n/g;
    const own = text.slice(s.ownRange.from, s.ownRange.to);
    let from = 0;
    for (const m of own.matchAll(blank)) {
      paras.push([s.ownRange.from + from, s.ownRange.from + m.index]);
      from = m.index + m[0].length;
    }
    paras.push([s.ownRange.from + from, s.ownRange.to]);
    const push = (a: number, b: number) => {
      const lead = text.slice(a, b).search(/\S/);
      if (lead < 0) return;
      out.push({ path: s.path, line: lineAt(a + lead), text: text.slice(a + lead, b).trimEnd() });
    };
    let start: number | null = null;
    let end = 0;
    for (const [a, b] of paras) {
      if (!text.slice(a, b).trim()) continue;
      if (start !== null && b - start > PIECE_CHARS) {
        push(start, end);
        start = null;
      }
      if (b - a > PIECE_CHARS) {
        for (let i = a; i < b; i += PIECE_CHARS) push(i, Math.min(b, i + PIECE_CHARS));
        continue;
      }
      start ??= a;
      end = b;
    }
    if (start !== null) push(start, end);
  }
  return out;
}

/** What the model reads for a piece: its heading path, then the piece. */
export const pieceInput = (p: Pick<MeaningPiece, "path" | "text">): string =>
  `${p.path.join(" > ")}\n${p.text}`;

/**
 * Below this, bge-small offers a section too rarely right to show. On
 * LongMemEval (2026-12-05) the session holding the answer scored 0.56 or more
 * nine times in ten, and an unrelated one up to about 0.69: hits are sections
 * to read, never claims.
 */
export const MEANING_MIN = 0.55;
export const MEANING_MAX = 5;

export type MeaningHit = { doc: string; path: string[]; line: number; text: string; score: number };

/**
 * The sections whose closest piece is nearest the query: one hit a section,
 * best first, none under `min`, none of the sections in `skip` (found already).
 */
export function nearestSections(
  scored: readonly MeaningHit[],
  skip: ReadonlySet<string> = new Set(),
  max = MEANING_MAX,
  min = MEANING_MIN,
): MeaningHit[] {
  const best = new Map<string, MeaningHit>();
  for (const h of scored) {
    if (h.score < min) continue;
    const key = sectionKey(h.doc, h.path);
    if (skip.has(key)) continue;
    const was = best.get(key);
    if (!was || h.score > was.score) best.set(key, h);
  }
  return [...best.values()].sort((a, b) => b.score - a.score).slice(0, max);
}

/** One key for a doc's section, to tell hits already found by their words. */
export const sectionKey = (doc: string, path: readonly string[]): string =>
  [doc, ...path].join("\u0000");

/** Dot product: cosine similarity, for vectors already normalised. */
export function dot(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i] ?? 0) * (b[i] ?? 0);
  return s;
}
