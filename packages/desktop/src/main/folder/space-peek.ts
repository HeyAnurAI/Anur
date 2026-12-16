import path from "node:path";
import { docTimes, listDocs } from "./list-docs.ts";
import { PEEK_DOCS, peekDoc, type PeekDoc } from "./peek-doc.ts";
import { textOf } from "./search.ts";

export { PEEK_DOCS, type PeekDoc };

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
    if (text !== null) out.push(peekDoc(text, rel));
  }
  return out;
}
