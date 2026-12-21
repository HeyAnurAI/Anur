/**
 * The map's edits to its Markdown, as text edits: Anur's page, the web map
 * and @heyanurai/map each apply them in their own editor. `tree` is always
 * `text` as it is now.
 */
import {
  bulletBlock,
  bulletEnd,
  bulletInsertEdit,
  bulletRemoveEdit,
  bulletRenameEdit,
  bulletShape,
  type TextEdit,
} from "../sections/bullets.ts";
import { headingParts } from "../sections/heading-marks.ts";
import { DEEPEST_HEADING, isBullet, type SectionTree } from "../sections/tree.ts";
import { moveSibling, positionAmong } from "./siblings.ts";

/** Before one sibling, or after another. */
export type SiblingPlace = { before: number | null; after: number | null };

/**
 * A heading one level under `parent`, after everything already under it, or
 * just after or before the sibling `by` names. Past the sixth level, where
 * Markdown has no heading, a bullet.
 */
export function addEdit(
  text: string,
  tree: SectionTree,
  parent: number,
  name: string,
  by?: { sibling: number | null; before: boolean },
): { edit: TextEdit; path: string[] } | null {
  const p = tree.sections[parent];
  if (!p) return null;
  const path = [...p.path, name];
  const sibling = p.children.map((c) => tree.sections[c]).find(Boolean);
  const level = sibling ? sibling.level : Math.max(2, p.level + 1);
  const near = by && by.sibling !== null ? tree.sections[by.sibling] : undefined;
  const beside = near && near.parent === parent ? near : undefined;
  // Markdown has six heading levels: under a sixth, a heading would land beside it, so a bullet goes under.
  if (level > DEEPEST_HEADING) {
    const mark = bulletShape(text, beside ?? sibling ?? p)?.mark;
    const edit = bulletInsertEdit(
      text,
      tree,
      p.index,
      bulletBlock(name, "", mark),
      beside && {
        before: by?.before ? beside.index : null,
        after: by?.before ? null : beside.index,
      },
    );
    return edit && { edit, path };
  }
  const heading = `${"#".repeat(level)} ${name}`;
  // Before a sibling: at its heading, the new one's own blank line after it.
  if (by?.before && beside?.headingRange) {
    const { from } = beside.headingRange;
    return { edit: { from, to: from, insert: `${heading}\n\n` }, path };
  }
  const at = beside ? beside.subtreeRange.to : p.subtreeRange.to;
  const before = text.slice(Math.max(0, at - 2), at);
  const lead = at === 0 ? "" : before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const tail = at < text.length ? "\n\n" : "\n";
  return { edit: { from: at, to: at, insert: `${lead}${heading}${tail}` }, path };
}

/** The heading line changes, or a title is written. With the name as written. */
export function renameEdit(
  text: string,
  tree: SectionTree,
  index: number,
  name: string,
): { edit: TextEdit; name: string } | null {
  const s = tree.sections[index];
  if (!s) return null;
  const clean = name.replace(/\s+/g, " ").trim();
  if (!s.headingRange) {
    // A doc with no title yet: the name becomes its first line, under any properties.
    const from = s.ownRange.from;
    return { edit: { from, to: from, insert: `# ${clean}\n\n` }, name: clean };
  }
  const bullet = bulletRenameEdit(text, s, clean);
  if (bullet) return { edit: bullet, name: clean };
  // Its words only: its level and the marks after them stay.
  const parts = headingParts(text, s);
  return parts && { edit: { from: parts.from, to: parts.to, insert: clean }, name: clean };
}

/** Its text moves among its siblings; null when nothing moves. */
export function moveEdit(
  text: string,
  tree: SectionTree,
  index: number,
  place: SiblingPlace,
): TextEdit | null {
  const parent = tree.sections.find((p) => p.children.includes(index));
  if (!parent) return null;
  const kids = parent.children;
  // Bullets sit a line apart, never a blank line: one would make every bullet of the list a paragraph.
  const tight = kids.some((k) => isBullet(tree.sections[k] ?? { level: 0 }));
  const spans = kids.map((k, n) => {
    const s = tree.sections[k];
    if (!s) return { from: 0, to: 0 };
    // The last bullet's range runs on to text after the list, which stays where it is.
    const last = tight && n === kids.length - 1;
    return { from: s.subtreeRange.from, to: last ? bulletEnd(text, s) : s.subtreeRange.to };
  });
  return moveSibling(text, spans, kids.indexOf(index), positionAmong(kids, index, place), tight);
}

/** Its heading, text and everything under it go; null for the title. */
export function deleteEdit(text: string, tree: SectionTree, index: number): TextEdit | null {
  const s = tree.sections[index];
  if (!s?.headingRange || index === 0) return null;
  // A bullet goes by its own lines: the last one's range runs on to text after the list.
  return (
    bulletRemoveEdit(text, s) ?? { from: s.headingRange.from, to: s.subtreeRange.to, insert: "" }
  );
}
