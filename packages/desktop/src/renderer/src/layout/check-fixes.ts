/**
 * A check's fixes as faint lines on the map (smart map 31.9), in Manual and
 * Accept edits, where its corrected text waits instead of landing. Each
 * changed line of the waiting edit is one fix: the words it changes, and the
 * source of the claim it corrects. Keep uses that one change, Drop sets it
 * aside; the rest stay. Auto never gets here: its fix has already landed.
 */
import { applyHunks, diffLines, splitLines, type Hunk, type PreviewPart } from "@anur/core";
import type { Claim } from "./check-state.ts";
import { changedWords } from "./change-summary.ts";

export type CheckFix = {
  /** The change's place in the edit's fixes (fixHunks): what Keep and Drop act on. */
  hunk: number;
  /** The words it replaces, empty for an added line. */
  was: string;
  /** The words it puts there, empty for a cut line. */
  now: string;
  /** Where the corrected claim comes from, when the check named it. */
  source: string | null;
};

/** The same text, give or take case, Markdown marks, spacing and an end stop. */
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, "")
    .replace(/[*_`]/g, "")
    .replace(/\s+/g, " ")
    .replace(/[.;:,\s]+$/, "")
    .trim();

/**
 * The edit's changes, a line at a time where lines were swapped one for one: a
 * check that corrects two lines in a row offers two fixes, each kept on its own.
 */
export function fixHunks(part: Pick<PreviewPart, "base" | "proposed">): {
  hunk: Hunk;
  removed: string;
  added: string;
}[] {
  const a = splitLines(part.base);
  const b = splitLines(part.proposed);
  return diffLines(a, b)
    .flatMap((h) =>
      h.aTo - h.aFrom === h.bTo - h.bFrom && h.aTo - h.aFrom > 1
        ? Array.from({ length: h.aTo - h.aFrom }, (_, k) => ({
            aFrom: h.aFrom + k,
            aTo: h.aFrom + k + 1,
            bFrom: h.bFrom + k,
            bTo: h.bFrom + k + 1,
          }))
        : [h],
    )
    .map((hunk) => ({
      hunk,
      removed: a.slice(hunk.aFrom, hunk.aTo).join(""),
      added: b.slice(hunk.bFrom, hunk.bTo).join(""),
    }));
}

/** The edit with only these fixes in it; null when none are left. */
export function withFixes<P extends Pick<PreviewPart, "base" | "proposed">>(
  part: P,
  keep: readonly number[],
): P | null {
  const kept = fixHunks(part)
    .filter((_, i) => keep.includes(i))
    .map((f) => f.hunk);
  if (kept.length === 0) return null;
  return { ...part, proposed: applyHunks(splitLines(part.base), splitLines(part.proposed), kept) };
}

export function checkFixes(
  part: Pick<PreviewPart, "base" | "proposed">,
  claims: readonly Claim[],
): CheckFix[] {
  const problems = claims.filter((c) => c.verdict === "wrong" || c.verdict === "missing");
  const changes = fixHunks(part).map(({ removed, added }, hunk) => ({
    hunk,
    removed,
    added,
    ...changedWords(removed, added),
  }));
  // The claim each change corrects: the wrong one it removes, or the missing one it adds;
  // a change worded past matching takes the first claim no other change took.
  const matched = changes.map(({ removed, added }) => {
    const gone = norm(removed);
    const put = norm(added);
    return problems.find((c) =>
      c.verdict === "wrong"
        ? gone !== "" && gone.includes(norm(c.claim))
        : put !== "" && put.includes(norm(c.claim)),
    );
  });
  const left = problems.filter((c) => !matched.includes(c));
  // Past matching, the claim sharing the most words with the change.
  const words = (s: string) =>
    new Set(
      norm(s)
        .split(/\W+/)
        .filter((w) => w.length > 2),
    );
  const closest = (text: string) => {
    const mine = words(text);
    let best: Claim | undefined;
    let most = 0;
    for (const c of left) {
      const n = [...words(`${c.claim} ${c.note}`)].filter((w) => mine.has(w)).length;
      if (n > most) [best, most] = [c, n];
    }
    return best;
  };
  return changes.flatMap(({ hunk, was, now, removed, added }, i) => {
    if (!was && !now) return [];
    const claim = matched[i] ?? closest(`${removed} ${added}`);
    return [{ hunk, was, now, source: claim?.source.trim() || null }];
  });
}

/** A source as the map shows it: a page's site, or a file's name. */
export function sourceLabel(source: string): string {
  try {
    return new URL(source).hostname.replace(/^www\./, "");
  } catch {
    return source.split("/").pop() ?? source;
  }
}
