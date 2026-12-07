/**
 * Folding in the left panel's Outline, as in Word's Navigation pane or
 * Obsidian's Outline: a heading with headings under it folds them away in
 * the list only. The page keeps its own folds; neither moves the other.
 */

export type OutlineHeading = { index: number; depth: number; key: string };

export type OutlineRow = OutlineHeading & {
  /** It has headings under it, so it has an arrow. */
  parent: boolean;
  folded: boolean;
  /** The section in focus, or the folded heading it's hidden under. */
  current: boolean;
};

/** The rows shown, given the folded headings' keys and the section in focus. */
export function outlineRows(
  headings: readonly OutlineHeading[],
  folded: ReadonlySet<string>,
  current: number,
): OutlineRow[] {
  const rows: OutlineRow[] = [];
  // While under a folded heading, its depth; rows deeper than it are hidden.
  let hiddenBelow: number | null = null;
  let hider: OutlineRow | null = null;
  headings.forEach((h, i) => {
    if (hiddenBelow !== null && h.depth > hiddenBelow) {
      if (h.index === current && hider) hider.current = true;
      return;
    }
    hiddenBelow = null;
    hider = null;
    const parent = (headings[i + 1]?.depth ?? 0) > h.depth;
    const isFolded = parent && folded.has(h.key);
    const row: OutlineRow = { ...h, parent, folded: isFolded, current: h.index === current };
    rows.push(row);
    if (isFolded) {
      hiddenBelow = h.depth;
      hider = row;
    }
  });
  return rows;
}

/** Folded headings per doc, kept while Anur runs, as the page keeps its folds. */
export const outlineFolds = new Map<string, Set<string>>();
