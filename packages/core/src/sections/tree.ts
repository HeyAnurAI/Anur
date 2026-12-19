import type { SyntaxNode, Tree } from "@lezer/common";
import { markdownParser } from "../markdown/index.ts";
import { readWikiLink } from "../markdown/wikilink.ts";
import type { SectionMarks } from "../map/marks.ts";
import type { Range, Section, SectionId, SectionLink } from "./section.ts";
import { splitMarks } from "./heading-marks.ts";

/**
 * Builds a doc's section tree from its Markdown (Data Model, "From file to
 * sections to map").
 *
 * - Each top-level heading starts a section; headings inside quotes,
 *   callouts or lists are text, as in Obsidian's outline.
 * - The title section is the root. When the doc's first heading is an H1
 *   with nothing but blank lines before it, that H1 is the title's heading;
 *   otherwise the title has no heading and is named after the file.
 * - Text before the first other heading belongs to the title.
 * - Frontmatter belongs to the file and is never in a section.
 * - A later H1 is a section under the title, at level 1.
 * - Markdown has six heading levels. Past the sixth, a bullet is a section:
 *   each bullet of a list right under a level-six heading, and each bullet
 *   under one of those, a level deeper every time. Its first line is its
 *   name, as a heading's is; its ranges are whole lines, as a heading's are.
 *
 * The open doc passes the editor's own parse tree, so the page and its
 * sections can never disagree; anything else lets this parse the text.
 */

/** A wiki link in a section's own text, resolved within the doc when it can be. */
export type TreeLink = Omit<SectionLink, "resolved"> & {
  /** True when the link points into this same doc. */
  sameDoc: boolean;
  /** The section it points to in this doc, by index; null when elsewhere, a block, or broken. */
  targetIndex: number | null;
};

export type SectionNode = {
  index: number;
  parent: number | null;
  children: number[];
  source: "markdown";
  path: string[];
  level: number;
  ordinal: number;
  order: number;
  headingRange: Range | null;
  ownRange: Range;
  subtreeRange: Range;
  /**
   * A bullet only: where Markdown ends it, with the bullets under it. Its
   * ranges run on to the next section, as a heading's do, so text after the
   * list is in the last bullet's range without being part of the bullet.
   */
  itemTo?: number;
  /** Its status, owner and priority, as written at the end of its heading (heading-marks.ts). */
  marks?: SectionMarks;
  linksOut: TreeLink[];
};

export type SectionTree = {
  /** Frontmatter, when the file has it; never part of a section. */
  frontmatter: Range | null;
  /** From the first non-blank character after any frontmatter to the end. */
  body: Range;
  /** Every section in document order; index 0 is the title. */
  sections: SectionNode[];
};

type Heading = { from: number; to: number; level: number; text: string; marks: SectionMarks };

/** The deepest level Markdown has a heading for; a section deeper than this is a bullet. */
export const DEEPEST_HEADING = 6;

/** A section written as a bullet, past the sixth heading level. */
export const isBullet = (s: { level: number }): boolean => s.level > DEEPEST_HEADING;

/** A bullet's first line: the space before its mark, the mark with any checkbox, then its name. */
export const BULLET_LINE = /^([ \t]*)([-*+])([ \t]+\[[ xX]\](?=[ \t]|$))?([ \t]*)(.*)$/;

const HEADING = /^(ATXHeading|SetextHeading)([1-6])$/;

function headingText(doc: string, node: SyntaxNode): string {
  let from = node.from;
  let to = node.to;
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.name !== "HeaderMark") continue;
    if (child.from === node.from) from = child.to;
    else to = Math.min(to, child.from);
  }
  return doc.slice(from, to).replace(/\s+/g, " ").trim();
}

/** Only headings, and bullet lists, that are direct children of the document. */
function topLevelHeadings(
  doc: string,
  tree: Tree,
): { headings: Heading[]; lists: SyntaxNode[]; frontmatter: Range | null } {
  const headings: Heading[] = [];
  const lists: SyntaxNode[] = [];
  let frontmatter: Range | null = null;
  for (let node = tree.topNode.firstChild; node; node = node.nextSibling) {
    if (node.name === "Frontmatter") frontmatter = { from: node.from, to: node.to };
    if (node.name === "BulletList") lists.push(node);
    const m = HEADING.exec(node.name);
    if (m?.[2]) {
      // The marks at its end aren't part of its name.
      const { words, marks } = splitMarks(headingText(doc, node));
      headings.push({ from: node.from, to: node.to, level: Number(m[2]), text: words, marks });
    }
  }
  return { headings, lists, frontmatter };
}

const lineStart = (doc: string, pos: number): number => doc.lastIndexOf("\n", pos - 1) + 1;

/** The bullet lists right inside `item` whose bullets start their own lines: `- - a` is one bullet. */
function listsIn(doc: string, item: SyntaxNode): SyntaxNode[] {
  const out: SyntaxNode[] = [];
  for (let c = item.firstChild; c; c = c.nextSibling)
    if (c.name === "BulletList" && !/\S/.test(doc.slice(lineStart(doc, c.from), c.from)))
      out.push(c);
  return out;
}

/**
 * The bullets of `lists` as sections under `parentIndex`, each with the
 * bullets under it, in page order. They share out the text up to `end`, where
 * their parent ends, as headings do: each runs to the next, the last to `end`.
 */
function addBullets(
  doc: string,
  lists: readonly SyntaxNode[],
  parentIndex: number,
  end: number,
  sections: SectionNode[],
): void {
  const parent = sections[parentIndex];
  if (!parent) return;
  const items: SyntaxNode[] = [];
  for (const list of lists)
    for (let item = list.firstChild; item; item = item.nextSibling)
      if (item.name === "ListItem") items.push(item);
  items.forEach((item, k) => {
    const from = lineStart(doc, item.from);
    const nl = doc.indexOf("\n", item.from);
    const lineTo = nl < 0 || nl > item.to ? item.to : nl;
    // A file with Windows line ends: the name stops before the return.
    const headTo = lineTo > from && doc[lineTo - 1] === "\r" ? lineTo - 1 : lineTo;
    const after = items[k + 1];
    const subtreeTo = after ? lineStart(doc, after.from) : end;
    const inner = listsIn(doc, item);
    const first = inner[0];
    const { words: name, marks } = splitMarks(
      (BULLET_LINE.exec(doc.slice(from, headTo))?.[5] ?? "").replace(/\s+/g, " ").trim(),
    );
    const siblings = parent.children.map((c) => sections[c]);
    const node: SectionNode = {
      index: sections.length,
      parent: parentIndex,
      children: [],
      source: "markdown",
      path: [...parent.path, name],
      level: parent.level + 1,
      ordinal: siblings.filter((s) => s?.path.at(-1) === name).length,
      order: siblings.length,
      headingRange: { from, to: headTo },
      ownRange: { from, to: first ? lineStart(doc, first.from) : subtreeTo },
      subtreeRange: { from, to: subtreeTo },
      itemTo: item.to,
      ...(Object.keys(marks).length ? { marks } : {}),
      linksOut: [],
    };
    parent.children.push(node.index);
    sections.push(node);
    addBullets(doc, inner, node.index, subtreeTo, sections);
  });
}

function firstNonBlank(doc: string, from: number): number {
  const m = /\S/.exec(doc.slice(from));
  return m ? from + m.index : doc.length;
}

/** The file name a doc is called by in links: `Notes` for `notes/Notes.md`. */
function linkName(fileName: string): string {
  return (fileName.split("/").pop() ?? fileName).replace(/\.md$/i, "");
}

export function buildSectionTree(
  doc: string,
  opts: { fileName: string; tree?: Tree },
): SectionTree {
  const tree = opts.tree ?? markdownParser.parse(doc);
  const { headings, lists, frontmatter } = topLevelHeadings(doc, tree);
  const bodyFrom = firstNonBlank(doc, frontmatter ? frontmatter.to : 0);
  const body: Range = { from: bodyFrom, to: doc.length };

  const first = headings[0];
  const titleHeading = first && first.level === 1 && first.from === bodyFrom ? first : null;
  const rest = titleHeading ? headings.slice(1) : headings;

  const sections: SectionNode[] = [
    {
      index: 0,
      parent: null,
      children: [],
      source: "markdown",
      path: [titleHeading ? titleHeading.text : linkName(opts.fileName)],
      level: 1,
      ordinal: 0,
      order: 0,
      headingRange: titleHeading ? { from: titleHeading.from, to: titleHeading.to } : null,
      ownRange: { from: bodyFrom, to: rest[0]?.from ?? doc.length },
      subtreeRange: { ...body },
      linksOut: [],
    },
  ];

  // Nest by level under the title; the title sits below every level.
  const stack: { index: number; level: number }[] = [{ index: 0, level: 0 }];
  rest.forEach((h, i) => {
    while (stack.length > 1 && (stack.at(-1)?.level ?? 0) >= h.level) stack.pop();
    const parentIndex = stack.at(-1)?.index ?? 0;
    const parent = sections[parentIndex];
    if (!parent) throw new Error("section tree: missing parent");

    const next = rest[i + 1];
    const subtreeEnd = rest.slice(i + 1).find((n) => n.level <= h.level)?.from ?? doc.length;
    const siblings = parent.children.map((c) => sections[c]);
    const node: SectionNode = {
      index: sections.length,
      parent: parentIndex,
      children: [],
      source: "markdown",
      path: [...parent.path, h.text],
      level: h.level,
      ordinal: siblings.filter((s) => s?.path.at(-1) === h.text).length,
      order: siblings.length,
      headingRange: { from: h.from, to: h.to },
      ownRange: { from: h.from, to: next?.from ?? doc.length },
      subtreeRange: { from: h.from, to: subtreeEnd },
      ...(Object.keys(h.marks).length ? { marks: h.marks } : {}),
      linksOut: [],
    };
    parent.children.push(node.index);
    sections.push(node);
    stack.push({ index: node.index, level: h.level });
    // No heading goes deeper: the bullets of the lists in its own text are its sections.
    if (h.level === DEEPEST_HEADING) {
      const mine = lists.filter((l) => l.from >= h.to && l.from < node.ownRange.to);
      const first = mine[0];
      if (first) {
        node.ownRange = { from: h.from, to: lineStart(doc, first.from) };
        addBullets(doc, mine, node.index, subtreeEnd, sections);
      }
    }
  });

  addLinks(doc, tree, opts.fileName, sections);
  return { frontmatter, body, sections };
}

/** The section whose own text holds this position. */
function ownerOf(sections: SectionNode[], pos: number): SectionNode | undefined {
  // Own ranges don't overlap and are in document order, except the title's, which starts first.
  for (let i = sections.length - 1; i >= 0; i--) {
    const s = sections[i];
    if (s && pos >= s.ownRange.from && pos < s.ownRange.to) return s;
  }
  return undefined;
}

/**
 * Resolve a heading reference the way Obsidian does: `A#B` names a heading B
 * somewhere under a heading A; the first match in document order wins, an
 * exact match before one that differs only in case. `^block` is not a section.
 */
/** The tasks under a section, at any depth, in reading order: the sections with a status below it (38.7). */
export function tasksUnder(sections: readonly SectionNode[], s: SectionNode): SectionNode[] {
  return s.children.flatMap((c) => {
    const n = sections[c];
    return n ? [...(n.marks?.status ? [n] : []), ...tasksUnder(sections, n)] : [];
  });
}

export function resolveHeading(sections: readonly SectionNode[], heading: string): number | null {
  if (heading.startsWith("^")) return null;
  const want = heading
    .split("#")
    .map((p) => p.trim())
    .filter(Boolean);
  if (want.length === 0) return null;
  const matches = (path: string[], fold: boolean) => {
    const f = (s: string) => (fold ? s.toLowerCase() : s);
    if (f(path.at(-1) ?? "") !== f(want.at(-1) ?? "")) return false;
    let at = path.length - 2;
    for (let w = want.length - 2; w >= 0; w--) {
      while (at >= 0 && f(path[at] ?? "") !== f(want[w] ?? "")) at--;
      if (at < 0) return false;
      at--;
    }
    return true;
  };
  for (const fold of [false, true]) {
    const hit = sections.find((s) => s.headingRange && matches(s.path, fold));
    if (hit) return hit.index;
  }
  return null;
}

function addLinks(doc: string, tree: Tree, fileName: string, sections: SectionNode[]) {
  const self = linkName(fileName).toLowerCase();
  tree.iterate({
    enter(node) {
      if (node.name !== "WikiLink" && node.name !== "WikiEmbed") return;
      const owner = ownerOf(sections, node.from);
      const link = readWikiLink(doc.slice(node.from, node.to));
      if (!owner || !link) return false;
      const sameDoc = link.target === "" || linkName(link.target).toLowerCase() === self;
      owner.linksOut.push({
        range: { from: node.from, to: node.to },
        target: link.target,
        heading: link.heading,
        alias: link.alias,
        embed: link.embed,
        sameDoc,
        targetIndex: sameDoc ? (link.heading ? resolveHeading(sections, link.heading) : 0) : null,
      });
      return false;
    },
  });
}

/**
 * Section records for a tree, once each section has an ID (task 1.12 mints
 * them). Links within the doc resolve to IDs, and links in from the same doc
 * are filled in; links from other docs are added by the index (group 8).
 */
export function toSectionRecords(
  tree: SectionTree,
  doc: Section["doc"],
  ids: readonly SectionId[],
): Section[] {
  if (ids.length !== tree.sections.length) throw new Error("one ID per section");
  const idAt = (i: number) => {
    const id = ids[i];
    if (!id) throw new Error(`no ID for section ${String(i)}`);
    return id;
  };
  const linksIn = tree.sections.map(() => new Set<SectionId>());
  for (const s of tree.sections) {
    for (const l of s.linksOut) {
      if (l.targetIndex !== null && l.targetIndex !== s.index)
        linksIn[l.targetIndex]?.add(idAt(s.index));
    }
  }
  return tree.sections.map((s) => ({
    id: idAt(s.index),
    doc,
    source: s.source,
    path: s.path,
    level: s.level,
    ordinal: s.ordinal,
    order: s.order,
    headingRange: s.headingRange,
    ownRange: s.ownRange,
    subtreeRange: s.subtreeRange,
    linksOut: s.linksOut.map((l) => ({
      range: l.range,
      target: l.target,
      heading: l.heading,
      alias: l.alias,
      embed: l.embed,
      resolved: l.targetIndex === null ? null : idAt(l.targetIndex),
    })),
    linksIn: [...(linksIn[s.index] ?? [])],
  }));
}
