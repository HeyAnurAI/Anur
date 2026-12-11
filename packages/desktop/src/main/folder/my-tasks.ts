import path from "node:path";
import { buildSectionTree, splitMarks, type SectionMarks, type SectionStatus } from "@anur/core";
import type { FolderState } from "../../shared/ipc-contract.ts";
import { textOf } from "./search.ts";

export type MyTask = {
  doc: string;
  /** The section's heading path, title first. */
  path: string[];
  index: number;
  marks: SectionMarks;
  /** Done or cancelled: listed only when it closed lately (`closedAt`). */
  closed: boolean;
};

const CLOSED = new Set(["done", "cancelled"]);

/** Owner marks are written with `_` for spaces, and people type names in any case. */
const norm = (s: string) => s.replace(/_/g, " ").trim().toLowerCase();

/**
 * Every task in the space owned by this person, open or closed: a section with a
 * status whose owner is one of `me` (their key, handle or name).
 */
export async function myTasks(
  folder: Pick<FolderState, "path" | "docs" | "offloaded">,
  me: readonly string[],
): Promise<MyTask[]> {
  const mine = new Set(me.filter(Boolean).map(norm));
  if (!mine.size) return [];
  const offloaded = new Set(folder.offloaded);
  const out: MyTask[] = [];
  for (const doc of folder.docs) {
    if (offloaded.has(doc) || !doc.toLowerCase().endsWith(".md")) continue;
    const text = await textOf(path.join(folder.path, doc));
    if (text === null) continue;
    // Cheap skip: a doc with no owner mark has no task of anyone's.
    if (!text.includes("@")) continue;
    const tree = buildSectionTree(text, { fileName: path.basename(doc) });
    for (const s of tree.sections) {
      const m = s.marks;
      if (!m?.status || !m.owner || !mine.has(norm(m.owner))) continue;
      out.push({ doc, path: s.path, index: s.index, marks: m, closed: CLOSED.has(m.status) });
    }
  }
  return out;
}

/** A version's status, from its first line: the heading with its marks. */
function statusOf(text: string): SectionStatus | undefined {
  const first = (text.split("\n", 1)[0] ?? "").replace(/^\s*(#{1,6}|[-*+](\s+\[[ xX]\])?)\s+/, "");
  return splitMarks(first).marks.status;
}

/**
 * When a section took the status it has now, from its versions (newest first):
 * the oldest of the latest run of versions with that status. Null when no version
 * says otherwise, as when it was already closed the first time Anur saw it.
 */
export function closedAt(
  versions: readonly { at: string; text: string }[],
  status: SectionStatus,
): string | null {
  let since: string | null = null;
  for (const v of versions) {
    if (statusOf(v.text) !== status) return since;
    since = v.at;
  }
  return null;
}
