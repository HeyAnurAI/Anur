import type { TextEdit } from "../../core/src/sections/bullets.ts";
import { addEdit, deleteEdit, moveEdit, renameEdit } from "../../core/src/map/edits.ts";
import type { SiblingPlace } from "../../core/src/map/edits.ts";
import { moveUnder } from "../../core/src/map/branch.ts";
import { keysOf } from "../../core/src/map/siblings.ts";
import { marksEdit, type MarksPatch } from "../../core/src/sections/heading-marks.ts";
import { buildSectionTree, type SectionTree } from "../../core/src/sections/tree.ts";

/**
 * A change to the note: its edits (offsets in the text it was made from, not
 * overlapping), the text after it, and which section each one there was before
 * (null: new).
 */
export type Change = {
  edits: TextEdit[];
  text: string;
  was: (number | null)[];
  /** The section to pick after it. */
  pick: number;
};

export function applyEdits(text: string, edits: readonly TextEdit[]): string {
  let out = text;
  for (const e of [...edits].sort((a, b) => b.from - a.from || b.to - a.to))
    out = out.slice(0, e.from) + e.insert + out.slice(e.to);
  return out;
}

/** How many sections are at or under `i`. */
const sizeAt = (tree: SectionTree, i: number): number =>
  1 + (tree.sections[i]?.children ?? []).reduce((n, c) => n + sizeAt(tree, c), 0);

/**
 * Which section of `was` each of `now` is: by heading path, and with as many
 * as before, by place too, so one renamed by typing is still itself.
 */
export function matchSections(was: SectionTree, now: SectionTree): (number | null)[] {
  const old = new Map(keysOf(was).map((k, i) => [k, i]));
  const by = keysOf(now).map((k) => old.get(k) ?? null);
  if (was.sections.length !== now.sections.length) {
    // The title is always the title.
    by[0] = 0;
    return by;
  }
  const used = new Set(by);
  return by.map((o, i) => o ?? (used.has(i) ? null : i));
}

function change(
  text: string,
  tree: SectionTree,
  fileName: string | undefined,
  edits: TextEdit[],
  order: (number | null)[],
  pick: (at: (old: number | null) => number) => number,
): Change {
  const next = applyEdits(text, edits);
  const now = buildSectionTree(next, { fileName: fileName ?? "Untitled.md" });
  const was = order.length === now.sections.length ? order : matchSections(tree, now);
  return {
    edits,
    text: next,
    was,
    pick: Math.max(
      0,
      pick((o) => was.indexOf(o)),
    ),
  };
}

export type Editing = { text: string; tree: SectionTree; fileName: string | undefined };

const all = (tree: SectionTree) => tree.sections.map((_, i): number | null => i);

/** Where a section put under `parent` comes in document order, among `rest`. */
function spot(
  tree: SectionTree,
  rest: readonly (number | null)[],
  parent: number,
  place?: SiblingPlace | null,
): number {
  if (place && place.before !== null) return rest.indexOf(place.before);
  const last = place?.after ?? parent;
  const inside = new Set(Array.from({ length: sizeAt(tree, last) }, (_, n) => last + n));
  return rest.reduce<number>((at, o, i) => (o !== null && inside.has(o) ? i + 1 : at), 0);
}

/** A new section under `parent`, last or by `place`, with a name none of its siblings has. */
export function addSection(
  { text, tree, fileName }: Editing,
  parent: number,
  by?: { sibling: number; before: boolean },
): Change | null {
  const taken = new Set(tree.sections[parent]?.children.map((c) => tree.sections[c]?.path.at(-1)));
  let name = "New section";
  for (let n = 2; taken.has(name); n++) name = `New section ${String(n)}`;
  const r = addEdit(text, tree, parent, name, by);
  if (!r) return null;
  const order = all(tree);
  const place = by && {
    before: by.before ? by.sibling : null,
    after: by.before ? null : by.sibling,
  };
  order.splice(spot(tree, order, parent, place), 0, null);
  return change(text, tree, fileName, [r.edit], order, (at) => at(null));
}

export function renameSection(
  { text, tree, fileName }: Editing,
  index: number,
  name: string,
): Change | null {
  if (!name.trim()) return null;
  const r = renameEdit(text, tree, index, name);
  if (!r || applyEdits(text, [r.edit]) === text) return null;
  return change(text, tree, fileName, [r.edit], all(tree), (at) => at(index));
}

/** A section with everything under it goes; the one it was under is picked. */
export function deleteSection({ text, tree, fileName }: Editing, index: number): Change | null {
  const edit = deleteEdit(text, tree, index);
  if (!edit) return null;
  const order = all(tree);
  order.splice(index, sizeAt(tree, index));
  const parent = tree.sections[index]?.parent ?? 0;
  return change(text, tree, fileName, [edit], order, (at) => at(parent));
}

/** A section with everything under it goes under `parent`: by `place` among its children, or last. */
export function moveSection(
  { text, tree, fileName }: Editing,
  index: number,
  parent: number,
  place: SiblingPlace | null,
): Change | { refused: string } | null {
  const s = tree.sections[index];
  if (!s) return null;
  let edits: TextEdit[];
  if (s.parent === parent && place) {
    const edit = moveEdit(text, tree, index, place);
    edits = edit ? [edit] : [];
  } else {
    const r = moveUnder(text, tree, index, parent, place ?? undefined);
    if ("refused" in r) return r;
    edits = r;
  }
  if (edits.length === 0) return null;
  const order = all(tree);
  const branch = order.splice(index, sizeAt(tree, index));
  order.splice(spot(tree, order, parent, place), 0, ...branch);
  return change(text, tree, fileName, edits, order, (at) => at(index));
}

export function markSection(
  { text, tree, fileName }: Editing,
  index: number,
  patch: MarksPatch,
): Change | null {
  const s = tree.sections[index];
  const edit = s && marksEdit(text, s, patch);
  return edit ? change(text, tree, fileName, [edit], all(tree), (at) => at(index)) : null;
}
