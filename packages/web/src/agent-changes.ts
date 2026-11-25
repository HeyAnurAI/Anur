/** The agent's changes to the map: made on a draft in order, then landed as one edit, or none. */
import { buildSectionTree, type SectionTree } from "@anur/core";
import type { MapChange } from "@anur/helper/protocol";
import { EditorState, type ChangeSet, type TransactionSpec } from "@codemirror/state";
import {
  addBox,
  asTyped,
  deleteBox,
  markdownSupport,
  moveBoxUnder,
  putOption,
  renameBox,
  type EditTarget,
} from "./shared.ts";

export const FILE = "Map.md";

export type Landed = { changes: ChangeSet; boxes: string[]; text: string } | { refused: string };

const treeOf = (text: string) => buildSectionTree(text, { fileName: FILE });
const named = (path: readonly string[]) => `“${path.join(" › ")}”`;

/** A box by its names from the title down, or why none or too many fit. */
export function findBox(
  tree: SectionTree,
  path: readonly string[],
  /** The title before these changes, which a later one may still use. */
  titleWas?: string,
): number | { refused: string } {
  const title = tree.sections[0]?.path[0] ?? "";
  const full = path[0] === titleWas ? [title, ...path.slice(1)] : path;
  const fits = (want: readonly string[]) =>
    tree.sections.filter(
      (s) => s.path.length === want.length && s.path.every((p, i) => p === want[i]),
    );
  let found = fits(full);
  if (found.length === 0) found = fits([title, ...path]);
  const [one] = found;
  if (found.length > 1) return { refused: `More than one box is ${named(path)}.` };
  return one ? one.index : { refused: `There's no box ${named(path)}.` };
}

export function changesFor(text: string, changes: readonly MapChange[]): Landed {
  const base = EditorState.create({ doc: text, extensions: [markdownSupport()] });
  let state = base;
  let all = base.changes([]);
  const draft: EditTarget = {
    get state() {
      return state;
    },
    dispatch(spec: TransactionSpec) {
      const tr = state.update(spec);
      all = all.compose(tr.changes);
      state = tr.state;
    },
  };
  const titleWas = treeOf(text).sections[0]?.path[0];
  const boxes: string[] = [];

  /** A box's own text, refused when it would make or swallow boxes. */
  const write = (index: number, body: string): string | null => {
    const tree = treeOf(state.doc.toString());
    const section = tree.sections[index];
    if (!section) return "That box is gone.";
    putOption(draft, FILE, section, { title: "", text: body }, "replace");
    const now = treeOf(state.doc.toString());
    const same =
      now.sections.length === tree.sections.length &&
      now.sections.every((s, i) => s.path.join("\n") === tree.sections[i]?.path.join("\n"));
    return same
      ? null
      : `The text for ${named(section.path)} can't hold headings. Add boxes instead.`;
  };

  for (const [n, change] of changes.entries()) {
    const refuse = (why: string): Landed => ({
      refused: `Change ${String(n + 1)}: ${why} Nothing was changed.`,
    });
    const tree = treeOf(state.doc.toString());
    const fresh = asTyped(draft, tree, FILE);
    const at = findBox(tree, change.op === "add" ? change.parent : change.box, titleWas);
    if (typeof at !== "number") return refuse(at.refused);
    const box = tree.sections[at];
    if (!box) return refuse("That box is gone.");
    switch (change.op) {
      case "add": {
        const name = change.name.replace(/\s+/g, " ").trim();
        if (!name) return refuse("A box needs a name.");
        const path = addBox(fresh, at, name);
        if (!path) return refuse(`“${name}” couldn't be added there.`);
        const now = treeOf(state.doc.toString());
        const parent = now.sections[at];
        const made = parent?.children.at(-1);
        if (now.sections.length !== tree.sections.length + 1 || made === undefined)
          return refuse(`“${name}” couldn't be added there.`);
        const why = change.text?.trim() ? write(made, change.text) : null;
        if (why) return refuse(why);
        boxes.push(name);
        break;
      }
      case "rename": {
        if (!change.name.trim()) return refuse("A box needs a name.");
        const name = renameBox(fresh, at, change.name);
        if (name === null || treeOf(state.doc.toString()).sections.length < tree.sections.length)
          return refuse(`${named(box.path)} couldn't be renamed.`);
        boxes.push(name);
        break;
      }
      case "write": {
        const why = write(at, change.text);
        if (why) return refuse(why);
        boxes.push(box.path.at(-1) ?? "");
        break;
      }
      case "move": {
        const to = findBox(tree, change.parent, titleWas);
        if (typeof to !== "number") return refuse(to.refused);
        const why = moveBoxUnder(fresh, at, to);
        if (why) return refuse(`${why}.`);
        boxes.push(box.path.at(-1) ?? "");
        break;
      }
      case "delete": {
        if (deleteBox(fresh, at) === "failed") return refuse("The middle box can't be deleted.");
        boxes.push(box.path.at(-1) ?? "");
        break;
      }
    }
  }
  return { changes: all, boxes: [...new Set(boxes)], text: state.doc.toString() };
}

/** Whether this text can be a box's own: no headings, and no fence left open. */
export function fitsInBox(body: string): boolean {
  const tree = treeOf(`# Map\n\n## Box\n\n${body.trim()}\n\n## Next\n`);
  return tree.sections.length === 3 && tree.sections[2]?.path.at(-1) === "Next";
}
