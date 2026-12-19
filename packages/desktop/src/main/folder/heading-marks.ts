import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  buildSectionTree,
  marksEdit,
  rolledUp,
  statusChanged,
  withIssueMarks,
  type IssueMarks,
  type MarksPatch,
  type SectionMarks,
  type SectionTree,
} from "@anur/core";
import { writeFileAtomic } from "../../vault/anur-folder.ts";
import { decodeDoc, encodeDoc } from "../../vault/doc-file.ts";

/**
 * Map marks live at the end of each heading in the doc itself (core's
 * heading-marks.ts), so Obsidian shows them too. These read them by section ID,
 * and write them into the file for a change made outside the page: an agent's
 * `anur_set_mark`, an Execute's status. The page writes its own through its editor.
 */

/** Each section's marks, by its ID: `ids[i]` is section `i`'s. */
export function marksById(tree: SectionTree, ids: readonly string[]): Record<string, SectionMarks> {
  const out: Record<string, SectionMarks> = {};
  tree.sections.forEach((s, i) => {
    const id = ids[i];
    if (id && s.marks && i > 0) out[id] = s.marks;
  });
  return out;
}

/**
 * Write marks into a doc's headings on disk, by section ID. `locate` gives the
 * IDs of the text as it is on disk. Returns the text written, or null when the
 * file couldn't be read or written, or nothing changed, and the text it had
 * before; `done[i]` says whether change `i` found its section.
 */
export async function writeHeadingMarks(
  folder: string,
  rel: string,
  locate: (rel: string, text: string) => Promise<{ ids: readonly string[] } | null>,
  changes: readonly { id: string; patch: MarksPatch }[],
  /** False for marks only moved, as from `.anur` into the file: nothing was set by anyone. */
  rollUps = true,
): Promise<{ text: string | null; before: string | null; done: boolean[] }> {
  const file = path.join(folder, rel);
  const none = { text: null, before: null, done: changes.map(() => false) };
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await readFile(file));
  } catch {
    return none;
  }
  const doc = decodeDoc(bytes);
  if (doc.mode !== "editable") return none;
  const at = await locate(rel, doc.text);
  if (!at) return none;
  let text = doc.text;
  const done: boolean[] = [];
  // One after another, each on the text the last one left: a heading's offsets move.
  for (const { id, patch } of changes) {
    const index = at.ids.indexOf(id);
    const s = buildSectionTree(text, { fileName: path.basename(rel) }).sections[index];
    if (index <= 0 || !s) {
      done.push(false);
      continue;
    }
    done.push(true);
    const edit = marksEdit(text, s, patch);
    if (edit) text = text.slice(0, edit.from) + edit.insert + text.slice(edit.to);
  }
  // The parents of the tasks whose status changed follow them (38.16).
  const name = { fileName: path.basename(rel) };
  const after = buildSectionTree(text, name);
  if (rollUps) text = rolledUp(text, after, statusChanged(buildSectionTree(doc.text, name), after));
  if (text === doc.text) return { text: null, before: doc.text, done };
  await writeFileAtomic(file, encodeDoc(text, doc));
  return { text, before: doc.text, done };
}

/** What a tracker's issue sets on the headings linked to it: any of status, owner, priority, due. */
export { withIssueMarks, type IssueMarks } from "@anur/core";

/**
 * Writes linked headings' marks into a doc on disk (`withIssueMarks`).
 * Returns the text written and the text it had, or nulls when the file
 * couldn't be read or nothing changed.
 */
export async function writeIssueMarks(
  folder: string,
  rel: string,
  patches: ReadonlyMap<string, IssueMarks>,
): Promise<{ text: string | null; before: string | null }> {
  const file = path.join(folder, rel);
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await readFile(file));
  } catch {
    return { text: null, before: null };
  }
  const doc = decodeDoc(bytes);
  if (doc.mode !== "editable") return { text: null, before: null };
  const linked = withIssueMarks(doc.text, path.basename(rel), patches);
  // Parent tasks follow the tasks under them (38.16); a linked parent stays its issue's.
  const name = { fileName: path.basename(rel) };
  const after = linked === doc.text ? null : buildSectionTree(linked, name);
  const text = after
    ? rolledUp(linked, after, statusChanged(buildSectionTree(doc.text, name), after))
    : linked;
  if (text === doc.text) return { text: null, before: doc.text };
  await writeFileAtomic(file, encodeDoc(text, doc));
  return { text, before: doc.text };
}
