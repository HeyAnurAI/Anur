import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  buildSectionTree,
  marksEdit,
  type MarksPatch,
  type SectionMarks,
  type SectionStatus,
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
  if (text === doc.text) return { text: null, before: doc.text, done };
  await writeFileAtomic(file, encodeDoc(text, doc));
  return { text, before: doc.text, done };
}

/**
 * `text` with the status of every heading linked to one of these issues set
 * to the issue's own, by issue address: a tracker's status written into the
 * heading's mark, so every reader of the file sees it.
 */
export function withIssueStatuses(
  text: string,
  fileName: string,
  statuses: ReadonlyMap<string, SectionStatus>,
): string {
  // One heading at a time, each on the text the last one left: a heading's offsets move.
  for (let from = 1; ;) {
    const sections = buildSectionTree(text, { fileName }).sections;
    let edited = false;
    for (let i = from; i < sections.length && !edited; i++) {
      const s = sections[i];
      const status = s?.marks?.issue ? statuses.get(s.marks.issue) : undefined;
      const edit = s && status ? marksEdit(text, s, { status }) : null;
      if (!edit) continue;
      text = text.slice(0, edit.from) + edit.insert + text.slice(edit.to);
      from = i + 1;
      edited = true;
    }
    if (!edited) return text;
  }
}

/**
 * Writes linked headings' statuses into a doc on disk (`withIssueStatuses`).
 * Returns the text written and the text it had, or nulls when the file
 * couldn't be read or nothing changed.
 */
export async function writeIssueStatuses(
  folder: string,
  rel: string,
  statuses: ReadonlyMap<string, SectionStatus>,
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
  const text = withIssueStatuses(doc.text, path.basename(rel), statuses);
  if (text === doc.text) return { text: null, before: doc.text };
  await writeFileAtomic(file, encodeDoc(text, doc));
  return { text, before: doc.text };
}
