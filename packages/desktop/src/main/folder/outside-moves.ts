/**
 * Docs moved or renamed outside Anur (an agent's shell, Finder, Obsidian): in
 * one look at the folder some docs went and some came. A move made in Anur
 * says so; these are found by what's left. A pair is one doc when:
 *
 * 1. the new doc has the text Anur last knew of the gone one (a rename),
 * 2. else it has the gone one's file name, and no other gone or new doc does
 *    (a move into another folder),
 * 3. else its folder is where a doc paired above went from the gone one's
 *    folder, with the same path below it (a folder moved, its READMEs too).
 *
 * Only a one-to-one match counts: two docs that could each be the one are left
 * alone, as new docs, rather than guessed (a wrong pair would give one doc
 * another's chats).
 */
export type Move = { from: string; to: string };

const nameOf = (p: string) => p.slice(p.lastIndexOf("/") + 1);
const dirOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");

export function pairMoves(
  gone: readonly string[],
  added: readonly string[],
  /** The text Anur last knew of a gone doc; null when it never had it. */
  lastOf: (rel: string) => string | null,
  /** A new doc's text now; null when it can't be read. */
  textOf: (rel: string) => string | null,
): Move[] {
  const pairs: Move[] = [];
  let left = [...gone];
  let fresh = [...added];
  const take = (from: string, to: string) => {
    pairs.push({ from, to });
    left = left.filter((g) => g !== from);
    fresh = fresh.filter((a) => a !== to);
  };
  const same = (a: string | null, b: string | null) =>
    a !== null && b !== null && a.trim() !== "" && a.trimEnd() === b.trimEnd();

  // 1. The same text.
  for (const g of [...left]) {
    const hits = fresh.filter((a) => same(lastOf(g), textOf(a)));
    const twins = left.filter((x) => hits.length === 1 && same(lastOf(x), textOf(hits[0] ?? "")));
    if (hits.length === 1 && twins.length === 1 && hits[0]) take(g, hits[0]);
  }
  // 2. The same file name, and only one of each.
  for (const g of [...left]) {
    const hits = fresh.filter((a) => nameOf(a) === nameOf(g));
    const twins = left.filter((x) => nameOf(x) === nameOf(g));
    if (hits.length === 1 && twins.length === 1 && hits[0]) take(g, hits[0]);
  }
  // 3. The same place under a folder that moved.
  const dirs = new Map<string, string>();
  for (const p of pairs) if (nameOf(p.from) === nameOf(p.to)) dirs.set(dirOf(p.from), dirOf(p.to));
  const under = (p: string, dir: string) => (dir ? p.startsWith(`${dir}/`) : true);
  for (const g of [...left]) {
    // The deepest folder that moved and holds it.
    const from = [...dirs.keys()].filter((d) => under(g, d)).sort((a, b) => b.length - a.length)[0];
    if (from === undefined) continue;
    const to = dirs.get(from) ?? "";
    const rest = from ? g.slice(from.length + 1) : g;
    const want = to ? `${to}/${rest}` : rest;
    if (fresh.includes(want)) take(g, want);
  }
  return pairs;
}

/**
 * A decision's scope after its doc moved: `section:<doc>#<section>`, with the doc's
 * path from its home (`home`, folder-relative; "~" is one's own, kept everywhere).
 * Null when its doc didn't move, or moved out of that home.
 */
export function movedScope(scope: string, home: string, docs: readonly Move[]): string | null {
  const m = /^section:([^#]*)#([\s\S]*)$/.exec(scope);
  if (!m || home === "~") return null;
  const [, doc = "", section = ""] = m;
  const at = home ? `${home}/${doc}` : doc;
  const move = docs.find((d) => d.from === at);
  if (!move) return null;
  if (home && !move.to.startsWith(`${home}/`)) return null;
  return `section:${home ? move.to.slice(home.length + 1) : move.to}#${section}`;
}
