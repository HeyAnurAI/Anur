import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { decodeDoc } from "../../vault/doc-file.ts";
import { linkedHeadings, type DocRead } from "./trackers.ts";

/** A doc's linked headings on disk; the file is read again only when its size or time changed. */
export async function readLinked(
  folder: string,
  rel: string,
  had: string | null,
): Promise<DocRead | null> {
  const file = path.join(folder, rel);
  try {
    const st = await stat(file);
    const stamp = `${String(st.size)}:${String(st.mtimeMs)}`;
    if (stamp === had) return { stamp };
    const doc = decodeDoc(new Uint8Array(await readFile(file)));
    return {
      stamp,
      linked: doc.mode === "editable" ? linkedHeadings(doc.text, path.basename(rel)) : [],
    };
  } catch {
    return null;
  }
}
