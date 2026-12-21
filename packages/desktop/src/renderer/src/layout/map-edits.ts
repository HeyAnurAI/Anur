/**
 * The map's edits to its Markdown, one undoable edit each: the app's page and
 * the web map's hidden editor both make them here.
 */
import {
  addEdit,
  branchText,
  buildSectionTree,
  deleteEdit,
  moveEdit,
  moveUnder,
  pasteUnder,
  renameEdit,
  sameIn,
  type SectionTree,
  type SiblingPlace,
} from "@anur/core";
import type { EditorState, TransactionSpec } from "@codemirror/state";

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
  const p = fresh.at(parent);
  if (p === null) return null;
  const near = by && { sibling: fresh.at(by.sibling), before: by.before };
  const r = addEdit(fresh.text, fresh.now, p, name, near);
  if (!r) return null;
  fresh.v.dispatch({ changes: r.edit, userEvent: "input.map" });
  return r.path;
}

/** The heading line changes, or a title is written. The name as written, or null. */
export function renameBox(fresh: Fresh, index: number, name: string): string | null {
  const i = fresh.at(index);
  const r = i === null ? null : renameEdit(fresh.text, fresh.now, i, name);
  if (!r) return null;
  fresh.v.dispatch({ changes: r.edit, userEvent: "input.map" });
  return r.name;
}

/** Its text moves among its siblings. */
export function moveBox(fresh: Fresh, index: number, place: SiblingPlace): void {
  const i = fresh.at(index);
  const before = place.before === null ? null : fresh.at(place.before);
  const after = place.after === null ? null : fresh.at(place.after);
  if (i === null || (place.before !== null && before === null)) return;
  if (place.after !== null && after === null) return;
  const edit = moveEdit(fresh.text, fresh.now, i, { before, after });
  if (edit) fresh.v.dispatch({ changes: edit, userEvent: "input.map" });
}

/** Under another, with everything under it. Why not, if refused. */
export function moveBoxUnder(
  fresh: Fresh,
  index: number,
  parent: number,
  place?: SiblingPlace,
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
  const edit = i === null ? null : deleteEdit(fresh.text, fresh.now, i);
  if (!edit) return "failed";
  fresh.v.dispatch({ changes: edit, userEvent: "delete.map" });
  return "deleted";
}
