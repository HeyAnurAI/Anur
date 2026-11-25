import { markdownParser } from "../markdown/index.ts";
import {
  BULLET_LINE,
  DEEPEST_HEADING,
  isBullet,
  type SectionNode,
  type SectionTree,
} from "./tree.ts";

/**
 * Sections past the sixth heading level, which Markdown writes as bullets
 * (tree.ts). A heading's text sits flush under it; a bullet's own text and the
 * bullets under it sit behind its mark, so every edit here keeps that space.
 * Text in, edits out: no editor, so the page, the map, the web map and the
 * main process all write a bullet the same way.
 */
export type TextEdit = { from: number; to: number; insert: string };

/** Where a new bullet goes among its parent's: before one sibling or after another. */
export type BulletPlace = { before: number | null; after: number | null };

const nextLine = (text: string, pos: number): number => {
  const nl = text.indexOf("\n", pos);
  return nl < 0 ? text.length : nl + 1;
};

/** `text` with `pad` before each line that has words. */
export function indentLines(text: string, pad: string): string {
  return text
    .split("\n")
    .map((line) => (line.trim() ? `${pad}${line}` : ""))
    .join("\n");
}

/** `text` with `pad` taken off each line, or as much of it as the line has. */
function dedent(text: string, pad: string): string {
  return text
    .split("\n")
    .map((line) => {
      if (line.startsWith(pad)) return line.slice(pad.length);
      const lead = /^[ \t]*/.exec(line)?.[0].length ?? 0;
      return line.slice(Math.min(lead, pad.length));
    })
    .join("\n");
}

/**
 * How a bullet is written: the space before its mark, the mark, and `pad`,
 * the space its own text and the bullets under it sit behind.
 */
export function bulletShape(
  text: string,
  s: SectionNode,
): { indent: string; mark: string; pad: string } | null {
  if (!isBullet(s) || !s.headingRange) return null;
  const m = BULLET_LINE.exec(text.slice(s.headingRange.from, s.headingRange.to));
  if (!m) return null;
  const indent = m[1] ?? "";
  const gap = m[3] ? (/^[ \t]*/.exec(m[3])?.[0] ?? "") : (m[4] ?? "");
  // Markdown: one to four spaces after the mark set where the text starts; anything else counts as one.
  const n = /^ {1,4}$/.test(gap) ? gap.length : 1;
  return { indent, mark: m[2] ?? "-", pad: `${indent}${" ".repeat(1 + n)}` };
}

/** The start of the line after where Markdown ends the bullet, kept inside `limit`. */
const itemEnd = (text: string, s: SectionNode, limit: number): number =>
  Math.min(nextLine(text, s.itemTo ?? limit), limit);

/** Where a bullet's own lines end: its name and its text, not the bullets under it. */
function ownEnd(text: string, s: SectionNode): number {
  const first = s.children[0];
  return first === undefined ? itemEnd(text, s, s.ownRange.to) : s.ownRange.to;
}

/**
 * Where a bullet ends with everything under it. Its range runs on to the next
 * section (tree.ts), so text after the list is in the last bullet's range
 * without being part of it: an edit to the bullet stops here.
 */
export function bulletEnd(text: string, s: SectionNode): number {
  return isBullet(s) ? itemEnd(text, s, s.subtreeRange.to) : s.subtreeRange.to;
}

/** A section's own text without its heading line or its bullet's name, flush left. */
export function sectionBody(text: string, s: SectionNode): string {
  const from = s.headingRange ? s.headingRange.to : s.ownRange.from;
  const shape = bulletShape(text, s);
  if (!shape) return text.slice(from, s.ownRange.to).trim();
  return dedent(text.slice(from, ownEnd(text, s)), shape.pad).trim();
}

/** The edit that makes `body` a bullet's own text, set in behind its mark; null when `s` is a heading. */
export function bulletBodyEdit(text: string, s: SectionNode, body: string): TextEdit | null {
  const shape = bulletShape(text, s);
  if (!shape || !s.headingRange) return null;
  const from = s.headingRange.to;
  const to = ownEnd(text, s);
  const clean = body.trim();
  const more = to > from;
  const insert = clean
    ? `\n\n${indentLines(clean, shape.pad)}${more ? "\n" : ""}`
    : more
      ? "\n"
      : "";
  return { from, to, insert };
}

/** The edit that adds `add` to the end of a bullet's own text; null when `s` is a heading. */
export function bulletAppendEdit(text: string, s: SectionNode, add: string): TextEdit | null {
  const body = sectionBody(text, s);
  return bulletBodyEdit(text, s, body ? `${body}\n\n${add.trim()}` : add);
}

/** The edit that renames a bullet: its mark and any checkbox stay; null when `s` is a heading. */
export function bulletRenameEdit(text: string, s: SectionNode, name: string): TextEdit | null {
  if (!isBullet(s) || !s.headingRange) return null;
  const m = BULLET_LINE.exec(text.slice(s.headingRange.from, s.headingRange.to));
  if (!m) return null;
  const lead = (m[1] ?? "").length + (m[2] ?? "").length + (m[3] ?? "").length;
  const gap = m[4] ?? "";
  return {
    from: s.headingRange.from + lead,
    to: s.headingRange.to,
    insert: `${gap || " "}${name}`,
  };
}

/** The edit that takes a bullet out with everything under it; null when `s` is a heading. */
export function bulletRemoveEdit(text: string, s: SectionNode): TextEdit | null {
  if (!bulletShape(text, s)) return null;
  const to = bulletEnd(text, s);
  let from = s.subtreeRange.from;
  // The file's last line, with no line break after it: the break before it goes instead.
  if (to === text.length && !text.endsWith("\n") && from > 0) from--;
  return { from, to, insert: "" };
}

/** A bullet with everything under it, flush left, as the clipboard and a move take it. */
export function bulletText(text: string, s: SectionNode): string {
  const shape = bulletShape(text, s);
  if (!shape) return "";
  return dedent(text.slice(s.subtreeRange.from, bulletEnd(text, s)), shape.indent).trimEnd();
}

/**
 * The edit that puts `block`, bullets written flush left, under `parent`: a
 * level-six heading or a bullet. After everything already under it, or by the
 * sibling `place` names. Null when `parent` takes headings, not bullets.
 */
export function bulletInsertEdit(
  text: string,
  tree: SectionTree,
  parent: number,
  block: string,
  place?: BulletPlace,
): TextEdit | null {
  const p = tree.sections[parent];
  if (!p || p.level < DEEPEST_HEADING) return null;
  const kids = p.children.flatMap((c) => {
    const k = tree.sections[c];
    return k && isBullet(k) ? [k] : [];
  });
  const named = place?.before ?? place?.after ?? null;
  const near = named === null ? kids.at(-1) : kids.find((k) => k.index === named);
  if (named !== null && !near) return null;
  const line = (at: number, indent: string): TextEdit => {
    const lines = indentLines(block.trimEnd(), indent);
    // Each bullet is whole lines: one at the file's end with no line break gets it before, not after.
    const open = at > 0 && text[at - 1] !== "\n";
    return { from: at, to: at, insert: open ? `\n${lines}` : `${lines}\n` };
  };
  if (near) {
    const shape = bulletShape(text, near);
    if (!shape) return null;
    const before = place?.before !== null && place?.before !== undefined;
    return line(before ? near.subtreeRange.from : bulletEnd(text, near), shape.indent);
  }
  const shape = bulletShape(text, p);
  // Under a bullet with none yet: after its own text, behind its mark.
  if (shape) return line(ownEnd(text, p), shape.pad);
  // Under a level-six heading with none yet: a list of its own, a blank line either side.
  const at = p.subtreeRange.to;
  const before = text.slice(Math.max(0, at - 2), at);
  const lead = at === 0 ? "" : before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const tail = at < text.length ? "\n\n" : "\n";
  return { from: at, to: at, insert: `${lead}${block.trimEnd()}${tail}` };
}

/** A bullet named `name`, flush left, with `body` as its text. */
export function bulletBlock(name: string, body = "", mark = "-"): string {
  const clean = body.trim();
  return clean ? `${mark} ${name}\n\n${indentLines(clean, "  ")}` : `${mark} ${name}`;
}

/**
 * The section at `index` with everything under it, written at `level`:
 * headings down to the sixth, bullets past it, flush left. What a move or a
 * paste writes when a section changes between the two.
 */
export function renderBranch(
  text: string,
  tree: SectionTree,
  index: number,
  level: number,
): string {
  const s = tree.sections[index];
  if (!s) return "";
  const name = s.path.at(-1) ?? "";
  const body = sectionBody(text, s);
  const kids = s.children.flatMap((c) => {
    const k = tree.sections[c];
    if (!k) return [];
    // A bullet is a section only under a level-six heading or a bullet: no level is skipped on the way there.
    const at =
      level >= DEEPEST_HEADING ? level + 1 : Math.min(DEEPEST_HEADING, level + k.level - s.level);
    return [{ at, text: renderBranch(text, tree, c, at) }];
  });
  if (level > DEEPEST_HEADING) {
    const parts = [bulletBlock(name, body)];
    // A blank line between its text and its bullets, so the text stays its own paragraph.
    if (body && kids.length) parts.push("");
    for (const k of kids) parts.push(indentLines(k.text, "  "));
    return parts.join("\n");
  }
  const parts = [`${"#".repeat(level)} ${name}`];
  if (body) parts.push(body);
  const bullets = kids.filter((k) => k.at > DEEPEST_HEADING).map((k) => k.text);
  if (bullets.length) parts.push(bullets.join("\n"));
  for (const k of kids) if (k.at <= DEEPEST_HEADING) parts.push(k.text);
  return parts.join("\n\n");
}

/** True when `md` is bullet lists and nothing else: pasted, each bullet is a section. */
export function onlyBullets(md: string): boolean {
  let any = false;
  for (let n = markdownParser.parse(md).topNode.firstChild; n; n = n.nextSibling) {
    if (n.name !== "BulletList") return false;
    any = true;
  }
  return any;
}
