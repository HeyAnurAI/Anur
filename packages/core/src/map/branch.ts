import {
  bulletBlock,
  bulletInsertEdit,
  bulletRemoveEdit,
  bulletText,
  onlyBullets,
  renderBranch,
} from "../sections/bullets.ts";
import {
  DEEPEST_HEADING,
  buildSectionTree,
  isBullet,
  type SectionNode,
  type SectionTree,
} from "../sections/tree.ts";

/**
 * A section with everything under it, as the map moves, copies and pastes
 * it: to another parent, its headings shifted to fit there, as one edit.
 * Only real headings shift: a "#" line in a code block is left alone.
 * Past the sixth level a section is a bullet: a branch that has one, or gets
 * one where it lands, is written out again, headings and bullets as its new
 * levels ask.
 */
export type Edit = { from: number; to: number; insert: string };
export type Refused = { refused: string };

const GONE = "That box is gone";

/** The level a new child of `parent` takes: its children's, else one under it (never the title's). */
function childLevel(tree: SectionTree, parent: SectionNode): number {
  const first = parent.children.map((c) => tree.sections[c]).find(Boolean);
  return first ? first.level : Math.max(2, parent.level + 1);
}

/** `branch` (its own text, starting at `base` in the doc) with each of `heads` moved `by` levels. */
function shift(text: string, base: number, heads: readonly SectionNode[], by: number): string {
  let out = text;
  // From the end, so earlier offsets stay true.
  for (const s of [...heads].sort(
    (a, b) => (b.headingRange?.from ?? 0) - (a.headingRange?.from ?? 0),
  )) {
    const r = s.headingRange;
    if (!r) continue;
    const from = r.from - base;
    const to = r.to - base;
    const line = out.slice(from, to);
    const atx = /^(\s{0,3})(#{1,6})(?=\s|$)/.exec(line);
    const level = s.level + by;
    // Its words as written, marks and all: a setext heading's first line.
    const name = line.split("\n")[0]?.trim() || (s.path.at(-1) ?? "");
    const next = atx
      ? `${atx[1] ?? ""}${"#".repeat(level)}${line.slice(atx[0].length)}`
      : // A heading underlined with === or ---: written as # from here on.
        `${"#".repeat(level)} ${name}${line.endsWith("\n") ? "\n" : ""}`;
    out = out.slice(0, from) + next + out.slice(to);
  }
  return out;
}

const under = (tree: SectionTree, s: SectionNode): SectionNode[] => {
  const out = [s];
  for (let i = 0; i < out.length; i++)
    for (const c of out[i]?.children ?? []) {
      const n = tree.sections[c];
      if (n) out.push(n);
    }
  return out;
};

/** The text to put at `at`, with a blank line either side, as a new section is added. */
function placed(text: string, at: number, block: string): Edit {
  const before = text.slice(Math.max(0, at - 2), at);
  const lead = at === 0 ? "" : before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const tail = at < text.length ? "\n\n" : "\n";
  return { from: at, to: at, insert: `${lead}${block.trimEnd()}${tail}` };
}

/** The section at `index` with everything under it, as Markdown. */
export function branchText(text: string, tree: SectionTree, index: number): string {
  const s = tree.sections[index];
  if (!s) return "";
  // A bullet goes flush left, as a list of its own.
  if (isBullet(s)) return `${bulletText(text, s)}\n`;
  return `${text.slice(s.subtreeRange.from, s.subtreeRange.to).trimEnd()}\n`;
}

/**
 * Move the section at `index`, with everything under it, under `parent`: by
 * `place` among its children (30.47), else last. One edit, so one undo, and
 * the section keeps its ID.
 */
export function moveUnder(
  text: string,
  tree: SectionTree,
  index: number,
  parent: number,
  place?: { before: number | null; after: number | null },
): Edit[] | Refused {
  const s = tree.sections[index];
  const p = tree.sections[parent];
  if (!s || !p) return { refused: "That box is gone" };
  if (index === 0 || !s.headingRange) return { refused: "The title stays where it is" };
  const branch = under(tree, s);
  if (branch.includes(p)) return { refused: "A box can't go inside itself" };
  const sibling = place?.before ?? place?.after ?? null;
  if (sibling === index) return [];
  if (sibling !== null && !p.children.includes(sibling)) return { refused: "That box is gone" };
  if (sibling === null && s.parent === parent && p.children.at(-1) === index) return [];
  const level = childLevel(tree, p);
  const by = level - s.level;
  const sib = sibling === null ? undefined : tree.sections[sibling];
  const at = !sib
    ? p.subtreeRange.to
    : place?.before !== null && place?.before !== undefined
      ? sib.subtreeRange.from
      : sib.subtreeRange.to;
  const from = s.subtreeRange.from;
  const deepest = Math.max(...branch.map((b) => b.level));
  if (deepest > DEEPEST_HEADING || deepest + by > DEEPEST_HEADING) {
    const block = renderBranch(text, tree, index, level);
    const add =
      level > DEEPEST_HEADING
        ? bulletInsertEdit(text, tree, parent, block, sib && place)
        : placed(text, at, block);
    if (!add) return { refused: GONE };
    return [bulletRemoveEdit(text, s) ?? { from, to: s.subtreeRange.to, insert: "" }, add];
  }
  const moved = shift(text.slice(from, s.subtreeRange.to), from, branch, by);
  const add = placed(text, at, moved);
  return [{ from, to: s.subtreeRange.to, insert: "" }, add];
}

/**
 * `md` pasted as the last child of `parent`, its top headings at the level
 * a child takes there. Text with no heading becomes a box: its first line
 * the name, the rest its text.
 */
export function pasteUnder(
  text: string,
  tree: SectionTree,
  parent: number,
  md: string,
): Edit | Refused {
  const p = tree.sections[parent];
  if (!p) return { refused: "That box is gone" };
  const clean = md.replace(/\r\n?/g, "\n").trim();
  if (!clean) return { refused: "Nothing to paste" };
  const level = childLevel(tree, p);
  const into = (block: string): Edit | Refused =>
    level > DEEPEST_HEADING
      ? (bulletInsertEdit(text, tree, parent, block) ?? { refused: GONE })
      : placed(text, p.subtreeRange.to, block);
  // Bullets and nothing else: each is a box, as a bullet box copied here is.
  const list = onlyBullets(clean);
  let source = list ? `${"#".repeat(DEEPEST_HEADING)} Pasted\n\n${clean}` : clean;
  let pasted = buildSectionTree(source, { fileName: "Pasted" });
  const heads = pasted.sections.filter((s) => s.headingRange);
  if (heads.length === 0) {
    const [first = "", ...rest] = clean.split("\n");
    const name =
      first
        .replace(/^[-*>\s]+/, "")
        .trim()
        .slice(0, 120) || "Pasted";
    const body = rest.join("\n").trim();
    return into(
      level > DEEPEST_HEADING
        ? bulletBlock(name, body)
        : `${"#".repeat(level)} ${name}${body ? `\n\n${body}` : ""}`,
    );
  }
  const top = Math.min(...heads.map((s) => s.level));
  const by = level - top;
  const deepest = Math.max(...heads.map((s) => s.level));
  // Text before the first heading has no box of its own: it goes under the first.
  const start = heads[0]?.headingRange?.from ?? 0;
  const lead = clean.slice(0, start).trim();
  const withLead = (block: string) => {
    if (!lead) return block;
    const nl = block.indexOf("\n");
    return nl < 0 ? `${block}\n\n${lead}` : `${block.slice(0, nl)}\n\n${lead}${block.slice(nl)}`;
  };
  if (!list && deepest <= DEEPEST_HEADING && deepest + by <= DEEPEST_HEADING)
    return placed(text, p.subtreeRange.to, withLead(shift(clean.slice(start), start, heads, by)));
  if (!list && lead) {
    source = withLead(clean.slice(start));
    pasted = buildSectionTree(source, { fileName: "Pasted" });
  }
  const title = pasted.sections[0];
  const roots = list
    ? (pasted.sections[1]?.children ?? [])
    : title?.headingRange
      ? [0]
      : (title?.children ?? []);
  const blocks = roots.map((r) => renderBranch(source, pasted, r, level));
  return into(blocks.join(level > DEEPEST_HEADING ? "\n" : "\n\n"));
}
