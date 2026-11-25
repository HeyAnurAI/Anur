/**
 * The map's edits to its Markdown, one undoable edit each: the app's page and
 * the web map's hidden editor both make them here.
 */
import {
  DEEPEST_HEADING,
  buildSectionTree,
  bulletBlock,
  bulletEnd,
  bulletInsertEdit,
  bulletRemoveEdit,
  bulletRenameEdit,
  bulletShape,
  isBullet,
  type SectionTree,
} from "@anur/core";
import type { EditorState, TransactionSpec } from "@codemirror/state";
import { branchText, moveUnder, pasteUnder } from "./section-branch.ts";
import { moveSibling, positionAmong, sameIn } from "./section-move.ts";

/** An editor, or a draft of its edits. */
export type EditTarget = {
  readonly state: EditorState;
  dispatch: (spec: TransactionSpec) => void;
};

/** The sections as the text is now: the map's tree can be a moment behind, and its ranges with it. */
export type Fresh = {
  v: EditTarget;
  text: string;
  now: SectionTree;
  at: (index: number) => number | null;
};

type Place = { before: number | null; after: number | null };

export const GONE = "That box is gone";

export function asTyped(v: EditTarget, shown: SectionTree, fileName: string): Fresh {
  const text = v.state.doc.toString();
  const now = buildSectionTree(text, { fileName });
  return { v, text, now, at: (index) => sameIn(shown, now, index) };
}

/**
 * A heading one level under `parent`, after everything already under it, or
 * just after or before the sibling `by` names. Past the sixth level, where
 * Markdown has no heading, a bullet. Returns its heading path.
 */
export function addBox(
  fresh: Fresh,
  parent: number,
  name: string,
  by?: { sibling: number; before: boolean },
): string[] | null {
  const pi = fresh.at(parent);
  const p = pi === null ? undefined : fresh.now.sections[pi];
  if (!p) return null;
  const { v, now } = fresh;
  const sibling = p.children.map((c) => now.sections[c]).find(Boolean);
  const level = sibling ? sibling.level : Math.max(2, p.level + 1);
  const si = by ? fresh.at(by.sibling) : null;
  const near = si === null ? undefined : now.sections[si];
  // Markdown has six heading levels: under a sixth, a heading would land beside it, so a bullet goes under.
  if (level > DEEPEST_HEADING) {
    const beside = near && near.parent === pi ? near : undefined;
    const mark = bulletShape(fresh.text, beside ?? sibling ?? p)?.mark;
    const edit = bulletInsertEdit(
      fresh.text,
      now,
      p.index,
      bulletBlock(name, "", mark),
      beside && {
        before: by?.before ? beside.index : null,
        after: by?.before ? null : beside.index,
      },
    );
    if (!edit) return null;
    v.dispatch({ changes: edit, userEvent: "input.map" });
    return [...p.path, name];
  }
  const heading = `${"#".repeat(level)} ${name}`;
  // Before a sibling: at its heading, the new one's own blank line after it.
  if (by?.before && near?.headingRange && near.parent === pi) {
    const from = near.headingRange.from;
    v.dispatch({ changes: { from, insert: `${heading}\n\n` }, userEvent: "input.map" });
    return [...p.path, name];
  }
  const at = near && near.parent === pi ? near.subtreeRange.to : p.subtreeRange.to;
  const before = v.state.doc.sliceString(Math.max(0, at - 2), at);
  const lead = at === 0 ? "" : before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const tail = at < v.state.doc.length ? "\n\n" : "\n";
  const insert = `${lead}${heading}${tail}`;
  v.dispatch({ changes: { from: at, insert }, userEvent: "input.map" });
  return [...p.path, name];
}

/** The heading line changes, or a title is written. The name as written, or null. */
export function renameBox(fresh: Fresh, index: number, name: string): string | null {
  const si = fresh.at(index);
  const s = si === null ? undefined : fresh.now.sections[si];
  if (!s) return null;
  const { v } = fresh;
  const clean = name.replace(/\s+/g, " ").trim();
  if (!s.headingRange) {
    // A doc with no title yet: the name becomes its first line.
    v.dispatch({ changes: { from: 0, insert: `# ${clean}\n\n` }, userEvent: "input.map" });
  } else {
    const bullet = bulletRenameEdit(fresh.text, s, clean);
    if (bullet) {
      v.dispatch({ changes: bullet, userEvent: "input.map" });
      return clean;
    }
    const line = v.state.doc.sliceString(s.headingRange.from, s.headingRange.to);
    const m = /^(\s{0,3}#{1,6}[ \t]+)(.*?)([ \t]+#+[ \t]*)?$/.exec(line.replace(/\n$/, ""));
    if (!m) return null;
    const from = s.headingRange.from + (m[1]?.length ?? 0);
    v.dispatch({
      changes: { from, to: from + (m[2]?.length ?? 0), insert: clean },
      userEvent: "input.map",
    });
  }
  return clean;
}

/** Its text moves among its siblings. */
export function moveBox(fresh: Fresh, index: number, place: Place): void {
  const { v, text, now } = fresh;
  const i = fresh.at(index);
  const before = place.before === null ? null : fresh.at(place.before);
  const after = place.after === null ? null : fresh.at(place.after);
  if (i === null || (place.before !== null && before === null)) return;
  if (place.after !== null && after === null) return;
  const parent = now.sections.find((p) => p.children.includes(i));
  if (!parent) return;
  const kids = parent.children;
  // Bullets sit a line apart, never a blank line: one would make every bullet of the list a paragraph.
  const tight = kids.some((k) => isBullet(now.sections[k] ?? { level: 0 }));
  const spans = kids.map((k, n) => {
    const s = now.sections[k];
    if (!s) return { from: 0, to: 0 };
    // The last bullet's range runs on to text after the list, which stays where it is.
    const last = tight && n === kids.length - 1;
    return { from: s.subtreeRange.from, to: last ? bulletEnd(text, s) : s.subtreeRange.to };
  });
  const to = positionAmong(kids, i, { before, after });
  const edit = moveSibling(text, spans, kids.indexOf(i), to, tight);
  if (edit) v.dispatch({ changes: edit, userEvent: "input.map" });
}

/** Under another, with everything under it. Why not, if refused. */
export function moveBoxUnder(
  fresh: Fresh,
  index: number,
  parent: number,
  place?: Place,
): string | null {
  const i = fresh.at(index);
  const p = fresh.at(parent);
  if (i === null || p === null) return GONE;
  const at = (n: number | null) => (n === null ? null : fresh.at(n));
  const where = place && { before: at(place.before), after: at(place.after) };
  if (where && where.before === null && where.after === null) return GONE;
  const r = moveUnder(fresh.text, fresh.now, i, p, where);
  if ("refused" in r) return r.refused;
  if (r.length) fresh.v.dispatch({ changes: r, userEvent: "input.map" });
  return null;
}

/** With everything under it, as Markdown, for the clipboard. */
export function copyBox(fresh: Fresh, index: number): string {
  const i = fresh.at(index);
  return i === null ? "" : branchText(fresh.text, fresh.now, i);
}

/** Markdown or text pasted under `parent`. Why not, if refused. */
export function pasteBox(fresh: Fresh, parent: number, md: string): string | null {
  const p = fresh.at(parent);
  if (p === null) return GONE;
  const r = pasteUnder(fresh.text, fresh.now, p, md);
  if ("refused" in r) return r.refused;
  fresh.v.dispatch({ changes: r, userEvent: "input.map" });
  return null;
}

/** Its heading, text and everything under it. */
export function deleteBox(fresh: Fresh, index: number): "deleted" | "failed" {
  const i = fresh.at(index);
  const s = i === null ? undefined : fresh.now.sections[i];
  if (!s?.headingRange || i === 0) return "failed";
  fresh.v.dispatch({
    // A bullet goes by its own lines: the last one's range runs on to text after the list.
    changes: bulletRemoveEdit(fresh.text, s) ?? {
      from: s.headingRange.from,
      to: s.subtreeRange.to,
    },
    userEvent: "delete.map",
  });
  return "deleted";
}
