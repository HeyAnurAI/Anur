/**
 * What a thread's agent is sent on a later turn about what it works from:
 * only the blocks that changed since it last knew them, not the whole bundle
 * again (2026-12-11: an hour's chat sent its 11k to 32k-character bundle 30
 * times for about 31k characters of change, a third of its context).
 *
 * Inside a block of the doc's own text, each of the doc's sections is its own
 * piece, so one edited paragraph sends its section, not the whole doc.
 */
import type { Bundle, BundleBlock } from "./bundle.ts";

/** A piece of a block: the block's own lines up to the doc's first heading, or one doc section. */
export type BundlePiece = { key: string; text: string; doc: boolean };

const HEADING = /^#{1,6}\s/;

/**
 * Every piece of a bundle, by a key that stays the same while the piece does:
 * the block's heading, and for the doc's text the heading of each of its
 * sections (with a count when two read the same).
 */
export function bundlePieces(blocks: readonly BundleBlock[]): BundlePiece[] {
  const out: BundlePiece[] = [];
  for (const b of blocks) {
    if (!b.doc) {
      out.push({ key: b.key, text: b.text, doc: false });
      continue;
    }
    const lines = b.text.split("\n");
    const seen = new Map<string, number>();
    let key = b.key;
    let start = 0;
    let fence = false;
    const close = (end: number) => {
      const text = lines.slice(start, end).join("\n").trimEnd();
      if (text || key === b.key) out.push({ key, text, doc: true });
    };
    lines.forEach((line, i) => {
      if (/^\s*(```|~~~)/.test(line)) fence = !fence;
      // The block's own heading line opens it; a heading inside a code block is text.
      if (i === 0 || fence || !HEADING.test(line)) return;
      close(i);
      const n = (seen.get(line) ?? 0) + 1;
      seen.set(line, n);
      key = `${b.key} › ${line.trim()}${n > 1 ? ` (${String(n)})` : ""}`;
      start = i;
    });
    close(lines.length);
  }
  return out;
}

/** Words that only say how long ago something was, such as a plugin's "Synced 1m ago". */
const AGO =
  /\b(just now|\d+\s?(?:s|m|h|d|w|mo|y|sec|secs|min|mins|hr|hrs|seconds?|minutes?|hours?|days?|weeks?|months?|years?)\s+ago)\b/gi;

/** A piece as compared: time passing alone is not a change. */
export const stable = (text: string) => text.replace(AGO, "·").trim();

/** Past this share of the bundle, the whole bundle goes again: a few pieces read better than many. */
export const WHOLE_OVER = 0.5;

export type Known = {
  /** What was last sent, piece by piece; null when nothing is known, as on a new session. */
  sent: readonly BundlePiece[] | null;
  /**
   * The doc's pieces the agent itself wrote last turn, as its working copy holds them: for
   * these, what it knows is its own text, not what was sent. Every other piece is what was sent.
   */
  view?: readonly BundlePiece[] | null;
};

export type BundleChange =
  | { kind: "none" }
  | { kind: "whole"; text: string }
  | { kind: "changed"; text: string; pieces: string[] };

/**
 * What to tell the agent about what it works from, against what it knows: nothing,
 * the pieces that changed, or the whole bundle when nothing is known or most of it changed.
 */
export function bundleChange(next: Bundle, known: Known): BundleChange {
  const whole = {
    kind: "whole" as const,
    text: `The sections this thread works from may have changed since your last turn. They now read:\n\n${next.markdown}`,
  };
  if (!known.sent) return whole;
  const pieces = bundlePieces(next.blocks);
  const byKey = (list: readonly BundlePiece[] | null | undefined) =>
    new Map((list ?? []).map((p) => [p.key, stable(p.text)]));
  const sent = byKey(known.sent);
  const view = known.view ? byKey(known.view) : null;
  // A piece the agent wrote itself is known as it wrote it; every other piece as it was sent.
  const knownOf = (p: BundlePiece) => (p.doc && view?.has(p.key) ? view : sent).get(p.key);
  const changed = pieces.filter((p) => knownOf(p) !== stable(p.text));
  const keys = new Set(pieces.map((p) => p.key));
  const gone = [...(view ?? new Map<string, string>()).keys(), ...sent.keys()].filter(
    (k, i, all) => !keys.has(k) && all.indexOf(k) === i,
  );
  if (changed.length === 0 && gone.length === 0) return { kind: "none" };
  const size = changed.reduce((n, p) => n + p.text.length, 0);
  if (size > next.markdown.length * WHOLE_OVER) return whole;
  const name = (key: string) => key.replace(/^## /, "");
  const text = [
    "Since your last turn, part of what this thread works from changed. Only what changed is below; everything else reads as you last saw it.",
    "",
    ...changed.flatMap((p) => [`### Now reads: ${name(p.key)}`, "", p.text, ""]),
    ...(gone.length ? ["### No longer there", "", ...gone.map((k) => `- ${name(k)}`), ""] : []),
  ]
    .join("\n")
    .trimEnd();
  return { kind: "changed", text, pieces: changed.map((p) => p.key) };
}
