/**
 * Which web tabs keep their page while they aren't in front, so switching back
 * doesn't reload them and an agent's page is there to work on. A page is a whole
 * browser process, so not all: every tab in an agent's group, the one in front,
 * and the person's most recently shown few. The rest unload and reload when shown.
 */
import { docOf, type Tabs } from "./tabs.ts";
import { isWebLink } from "./web-link.ts";

/** The person's web tabs kept alive, by when they were last shown, the one in front included. */
export const KEEP_RECENT_WEB = 4;
/** How many shown tabs are remembered, newest first; enough to refill the few kept as tabs close. */
const REMEMBERED = 20;

export type AliveWeb = { tab: string; url: string };

/** The tab just shown goes first among those last shown. */
export const shownNow = (recent: readonly string[], tab: string): string[] =>
  [tab, ...recent.filter((x) => x !== tab)].slice(0, REMEMBERED);

/**
 * The web tabs whose page stays mounted, ordered by tab id, never by place in
 * the strip: React moves a node to reorder it, and a moved webview reloads.
 */
export function aliveWebTabs(
  t: Tabs,
  recent: readonly string[],
  keep = KEEP_RECENT_WEB,
): AliveWeb[] {
  const web = new Map<string, string>();
  for (const x of t.tabs) {
    const at = docOf(x);
    if (at && isWebLink(at)) web.set(x.id, at);
  }
  const agents = new Set(t.groups.filter((g) => g.thread).map((g) => g.id));
  const kept = new Set<string>();
  if (t.active && web.has(t.active)) kept.add(t.active);
  for (const x of t.tabs) if (x.group && agents.has(x.group) && web.has(x.id)) kept.add(x.id);
  let mine = 0;
  for (const id of recent) {
    if (mine >= keep) break;
    if (!web.has(id)) continue;
    kept.add(id);
    mine++;
  }
  return [...kept]
    .map((tab) => ({ tab, url: web.get(tab) ?? "" }))
    .sort((a, b) => (a.tab < b.tab ? -1 : a.tab > b.tab ? 1 : 0));
}
