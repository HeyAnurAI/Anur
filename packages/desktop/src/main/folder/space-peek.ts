import path from "node:path";
import { buildSectionTree } from "@anur/core";
import { docTimes, listDocs } from "./list-docs.ts";
import { textOf } from "./search.ts";

/** One doc as Open a space draws it, read from its file. */
export type PeekDoc = { name: string; headings: number; open: number; done: number };

/** How many docs the preview draws, newest first: what fits beside the list. */
export const PEEK_DOCS = 5;
/** Past this many docs the folder isn't walked for times: a big repo stays quick to hover. */
const PEEK_LIST = 2000;

/**
 * A space's newest docs, each with its headings and tasks counted from the file,
 * for the map Open a space draws while a space is hovered. Only what the files say.
 */
export async function peekSpace(root: string): Promise<PeekDoc[]> {
  const { docs } = await listDocs(root, PEEK_LIST);
  const times = await docTimes(root, docs);
  const newest = [...docs]
    .sort((a, b) => (times[b]?.[0] ?? 0) - (times[a]?.[0] ?? 0))
    .slice(0, PEEK_DOCS);
  const out: PeekDoc[] = [];
  for (const rel of newest) {
    const text = await textOf(path.join(root, rel));
    if (text === null) continue;
    const tree = buildSectionTree(text, { fileName: path.basename(rel) });
    let headings = 0;
    let open = 0;
    let done = 0;
    for (const s of tree.sections) {
      if (s.index > 0 && s.headingRange) headings++;
      const st = s.marks?.status;
      if (st === "done") done++;
      else if (st && st !== "cancelled") open++;
    }
    out.push({ name: tree.sections[0]?.path[0] ?? rel, headings, open, done });
  }
  return out;
}
