/**
 * Which docs keep their page and map while their tab isn't in front, so switching
 * back is instant: no reading, no rebuilding, and each keeps its undo history. People
 * go back and forth between a few tabs that are rarely side by side, so it's the most
 * recently shown, not the neighbours. One page per doc: tabs on one doc share it.
 * A kept page that isn't in front stands down (Page.tsx `shown`): it follows its
 * file but never writes it, and takes no keys.
 */
import { docOf, type Tabs } from "./tabs.ts";

/** Docs kept, the one in front included. A starting number, not measured: a page is a few MB. */
export const KEEP_RECENT_DOCS = 3;

/**
 * The docs whose page stays mounted: the one in front, then the most recently shown
 * that a tab still shows, `keep` in all. Ordered by path, never by when shown, so a
 * switch never moves a page in the DOM.
 */
export function aliveDocs(
  t: Tabs,
  recent: readonly string[],
  front: string | null,
  keep = KEEP_RECENT_DOCS,
): string[] {
  const open = new Set(t.tabs.map((x) => docOf(x)));
  const kept: string[] = [];
  for (const path of [front, ...recent]) {
    if (kept.length >= keep) break;
    if (path && open.has(path) && !kept.includes(path)) kept.push(path);
  }
  return kept.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}
