import { buildSectionTree } from "@anur/core";

/** One doc as Open a space draws it, read from its file. */
export type PeekDoc = { name: string; headings: number; open: number; done: number };

/** How many docs the preview draws, newest first: what fits beside the list. */
export const PEEK_DOCS = 5;

/**
 * A doc's title, headings and tasks open and done, counted from its text: what Open a
 * space draws for it. No disk, so the web's browser space counts its docs the same way.
 */
export function peekDoc(text: string, rel: string): PeekDoc {
  const tree = buildSectionTree(text, { fileName: rel.split("/").pop() ?? rel });
  let headings = 0;
  let open = 0;
  let done = 0;
  for (const s of tree.sections) {
    if (s.index > 0 && s.headingRange) headings++;
    const st = s.marks?.status;
    if (st === "done") done++;
    else if (st && st !== "cancelled") open++;
  }
  return { name: tree.sections[0]?.path[0] ?? rel, headings, open, done };
}
