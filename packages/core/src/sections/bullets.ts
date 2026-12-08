import { markdownParser } from "../markdown/index.ts";
import { headingParts } from "./heading-marks.ts";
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

/** How wide `space` is, a tab running to the next stop of four as Markdown counts it. */
function columns(space: string): number {
  let at = 0;
  for (const ch of space) at = ch === "\t" ? at + 4 - (at % 4) : at + 1;
  return at;
}

/** `text` with `pad` before each line that has words. */
export function indentLines(text: string, pad: string): string {
  return text
    .split("\n")
    .map((line) => (line.trim() ? `${pad}${line}` : ""))
    .join("\n");
}

/** `text` with `pad` taken off each line, or as much space as the line has, up to its length. */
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

/** How a bullet is written. */
type Shape = {
  /** The space before its mark. */
  indent: string;
  mark: string;
  /** Its checkbox, `[ ]` or `[x]`, when it is a task. */
  check: string;
  /** Where its name starts, from the start of its line. */
  nameAt: number;
  named: boolean;
  /** A tab before its mark or after it: Markdown keeps a later paragraph in such a bullet only once it is written with spaces. */
  tabbed: boolean;
  /** The space a bullet under it sits behind. */
  pad: string;
};

export function bulletShape(text: string, s: SectionNode): Shape | null {
  if (!isBullet(s) || !s.headingRange) return null;
  const m = BULLET_LINE.exec(text.slice(s.headingRange.from, s.headingRange.to));
  if (!m) return null;
  const indent = m[1] ?? "";
  const mark = m[2] ?? "-";
  const box = m[3] ?? "";
  const gap = box ? (/^[ \t]*/.exec(box)?.[0] ?? "") : (m[4] ?? "");
  // Markdown: one to four spaces after the mark set where the text starts; anything else counts as one.
  const n = /^ {1,4}$/.test(gap) ? gap.length : 1;
  return {
    indent,
    mark,
    check: box.trim(),
    nameAt: indent.length + mark.length + box.length + (m[4] ?? "").length,
    named: (m[5] ?? "").trim() !== "",
    tabbed: indent.includes("\t") || gap.includes("\t"),
    pad: gap.includes("\t") ? `${indent}\t` : `${indent}${" ".repeat(1 + n)}`,
  };
}

/** A bullet's mark, with its checkbox when it is a task: what a move keeps. */
function bulletLead(text: string, s: SectionNode): string {
  const shape = bulletShape(text, s);
  return shape ? `${shape.mark}${shape.check ? ` ${shape.check}` : ""}` : "-";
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

/**
 * Text that follows the bullet `s` without being part of it: after the list
 * it ends, or between two lists. It is in the bullet's range, since ranges
 * share out every character (tree.ts), and belongs to the section above it.
 */
export function bulletTail(text: string, tree: SectionTree, s: SectionNode): string {
  const parent = s.parent === null ? undefined : tree.sections[s.parent];
  if (!isBullet(s) || !parent) return "";
  const to = Math.min(s.subtreeRange.to, bulletEnd(text, parent));
  const pad = bulletShape(text, parent)?.pad ?? "";
  return dedent(text.slice(bulletEnd(text, s), to), pad).trim();
}

/**
 * A section's own text as an agent reads it: with the text after and between
 * the lists of bullets under it, which no bullet's own text holds.
 */
export function sectionText(text: string, tree: SectionTree, s: SectionNode): string {
  const tails = s.children.flatMap((c) => {
    const k = tree.sections[c];
    return k ? [bulletTail(text, tree, k)] : [];
  });
  return [sectionBody(text, s), ...tails].filter(Boolean).join("\n\n");
}

/** Where a bullet's own text is on the page, and how it is written there. */
export type BulletBody = {
  /** From the end of its name's line to the start of the line after its text. */
  from: number;
  to: number;
  /**
   * The edit that writes the bullet's own line with spaces, when it has a tab
   * before or after its mark: made with the first write, since Markdown keeps
   * a paragraph after a blank line in such a bullet only then.
   */
  fix: TextEdit | null;
  /** What goes between `from` and `to` for this text, set in behind the mark. */
  write: (body: string) => string;
  /** The text between `from` and `to`, flush left. */
  read: (raw: string) => string;
};

/** Null when `s` is a heading, which keeps its text flush under it. */
export function bulletBody(text: string, s: SectionNode): BulletBody | null {
  const shape = bulletShape(text, s);
  if (!shape || !s.headingRange) return null;
  const from = s.headingRange.to;
  const to = ownEnd(text, s);
  const flat = " ".repeat(columns(shape.indent));
  const pad = shape.tabbed ? `${flat}  ` : shape.pad;
  const fix = shape.tabbed
    ? {
        from: s.headingRange.from,
        to: s.headingRange.from + shape.nameAt,
        insert: `${flat}${shape.mark}${shape.check ? ` ${shape.check}` : ""}${shape.named ? " " : ""}`,
      }
    : null;
  // A line break after the bullet's line ends its text; at the file's end there is none.
  const more = to > from;
  // A bullet with no name starts on a blank line as it is: a second one would end it.
  const sep = shape.named ? "\n\n" : "\n";
  return {
    from,
    to,
    fix,
    write: (body) => {
      const clean = body.trim();
      return clean ? `${sep}${indentLines(clean, pad)}${more ? "\n" : ""}` : more ? "\n" : "";
    },
    read: (raw) => dedent(raw, pad).trim(),
  };
}

/** The edit that makes `body` a bullet's own text, set in behind its mark; null when `s` is a heading. */
export function bulletBodyEdit(text: string, s: SectionNode, body: string): TextEdit | null {
  const at = bulletBody(text, s);
  if (!at) return null;
  const insert = at.write(body);
  if (!at.fix) return { from: at.from, to: at.to, insert };
  return {
    from: at.fix.from,
    to: at.to,
    insert: `${at.fix.insert}${text.slice(at.fix.to, at.from)}${insert}`,
  };
}

/** The edit that adds `add` to the end of a bullet's own text; null when `s` is a heading. */
export function bulletAppendEdit(text: string, s: SectionNode, add: string): TextEdit | null {
  const body = sectionBody(text, s);
  return bulletBodyEdit(text, s, body ? `${body}\n\n${add.trim()}` : add);
}

/** The edit that renames a bullet: its mark and any checkbox stay; null when `s` is a heading. */
export function bulletRenameEdit(text: string, s: SectionNode, name: string): TextEdit | null {
  const shape = bulletShape(text, s);
  if (!shape || !s.headingRange) return null;
  const from = s.headingRange.from + shape.nameAt;
  const spaced = /[ \t]$/.test(text.slice(s.headingRange.from, from));
  return {
    from,
    // Its marks after its name stay.
    to: headingParts(text, s)?.to ?? s.headingRange.to,
    insert: `${spaced ? "" : " "}${name.replace(/\s+/g, " ").trim()}`,
  };
}

/** The edit that takes a bullet out with everything under it; null when `s` is a heading. */
export function bulletRemoveEdit(text: string, s: SectionNode): TextEdit | null {
  if (!bulletShape(text, s)) return null;
  return { from: s.subtreeRange.from, to: bulletEnd(text, s), insert: "" };
}

/** A bullet with everything under it, flush left, as the clipboard takes it. */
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

/** A bullet named `name`, flush left, with `body` as its text. `lead` is its mark, with its checkbox for a task. */
export function bulletBlock(name: string, body = "", lead = "-"): string {
  const clean = body.trim();
  const first = name ? `${lead} ${name}` : lead;
  // A bullet with no name starts on a blank line as it is: a second one would end it.
  return clean ? `${first}${name ? "\n\n" : "\n"}${indentLines(clean, "  ")}` : first;
}

/** A section's name as its heading writes it, with the marks after it: a move keeps them. */
function writtenName(text: string, s: SectionNode): string {
  const parts = headingParts(text, s);
  return parts ? text.slice(parts.from, parts.marksTo) : (s.path.at(-1) ?? "");
}

/**
 * The section at `index` with everything under it, written at `level`:
 * headings down to the sixth, bullets past it, flush left. What a move or a
 * paste writes when a section changes between the two. Every word goes with
 * it: text after or between the lists under a section follows the bullet it
 * came after.
 */
export function renderBranch(
  text: string,
  tree: SectionTree,
  index: number,
  level: number,
): string {
  const s = tree.sections[index];
  if (!s) return "";
  const name = writtenName(text, s);
  const body = sectionBody(text, s);
  const parts: { bullet: boolean; text: string }[] = [];
  for (const c of s.children) {
    const k = tree.sections[c];
    if (!k) continue;
    // A bullet is a section only under a level-six heading or a bullet: no level is skipped on the way there.
    const at =
      level >= DEEPEST_HEADING ? level + 1 : Math.min(DEEPEST_HEADING, level + k.level - s.level);
    parts.push({ bullet: at > DEEPEST_HEADING, text: renderBranch(text, tree, c, at) });
    const tail = bulletTail(text, tree, k);
    if (tail) parts.push({ bullet: false, text: tail });
  }
  if (level > DEEPEST_HEADING) {
    const out = [bulletBlock(name, body, bulletLead(text, s))];
    // A blank line between text and bullets, so the text stays its own paragraph.
    let apart = body !== "";
    for (const p of parts) {
      if (apart || !p.bullet) out.push("");
      out.push(indentLines(p.text, "  "));
      apart = !p.bullet;
    }
    return out.join("\n");
  }
  const out = [`${"#".repeat(level)} ${name}`];
  if (body) out.push(body);
  let list: string[] = [];
  const close = () => {
    if (list.length) out.push(list.join("\n"));
    list = [];
  };
  for (const p of parts) {
    if (p.bullet) list.push(p.text);
    else {
      close();
      out.push(p.text);
    }
  }
  close();
  return out.join("\n\n");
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
