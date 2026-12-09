import { mkdir, readdir } from "node:fs/promises";
import path from "node:path";
import {
  ANUR_DIR,
  PreviewFile,
  anurPaths,
  currentPreview,
  encodePreviewFile,
  type DocId,
  type PreviewPart,
} from "@anur/core";
import { writeFileAtomic } from "../../vault/anur-folder.ts";
import { readFile } from "../../vault/anur-copy.ts";

/**
 * Previews on disk (task 1.8's format): one file per thread per doc per
 * device, `docs/<doc>/previews/<device>/<preview>.json`. Across devices the
 * newest file wins, and a file holds only what is still undecided, so an
 * applied or rejected part is simply gone from the next one.
 */

/** A thread's preview of a doc is named after the thread: one per thread per doc. */
export const previewIdOf = (thread: string) => `p${thread}`;

export class PreviewStore {
  constructor(
    private readonly folder: string,
    private readonly device: string,
    /** A doc's `.anur/`, in its home (18.15.2); the folder's when not given. */
    private readonly anurOf: (doc: DocId) => string = () => path.join(folder, ANUR_DIR),
    /** Where a private chat's previews go instead: this Mac's own, never the folder's. */
    private readonly privateAnurOf: ((doc: DocId) => string) | null = null,
    private readonly isPrivate: (doc: DocId, thread: string) => boolean = () => false,
  ) {}

  private dirIn(anur: string, doc: DocId) {
    return path.join(anur, anurPaths.doc(doc), "previews");
  }

  /** Every place the doc's previews may be: the folder's, then this Mac's private one. */
  private dirs(doc: DocId) {
    const shared = this.dirIn(this.anurOf(doc), doc);
    return this.privateAnurOf ? [shared, this.dirIn(this.privateAnurOf(doc), doc)] : [shared];
  }

  /** The thread's current preview of the doc, or null when it has none. */
  async read(doc: DocId, thread: string): Promise<PreviewFile | null> {
    const id = previewIdOf(thread);
    const files = (
      await Promise.all(
        this.dirs(doc).map(async (dir) => {
          const devices = await readdir(dir).catch(() => [] as string[]);
          return Promise.all(
            devices.map(async (dev) => {
              try {
                const raw = await readFile(path.join(dir, dev, `${id}.json`), "utf8");
                const parsed = PreviewFile.safeParse(JSON.parse(raw));
                return parsed.success ? parsed.data : null;
              } catch {
                return null;
              }
            }),
          );
        }),
      )
    ).flat();
    return currentPreview(files.filter((f): f is PreviewFile => f !== null));
  }

  /** Every thread's current preview of the doc that still proposes something. */
  async list(doc: DocId): Promise<PreviewFile[]> {
    const ids = new Set<string>();
    for (const dir of this.dirs(doc))
      for (const dev of await readdir(dir).catch(() => [] as string[])) {
        try {
          for (const n of await readdir(path.join(dir, dev)))
            if (n.endsWith(".json")) ids.add(n.slice(0, -5));
        } catch {
          // Not a folder: skip it.
        }
      }
    const previews = await Promise.all(
      [...ids].filter((id) => id.startsWith("p")).map((id) => this.read(doc, id.slice(1))),
    );
    return previews.filter((p): p is PreviewFile => p !== null && p.parts.length > 0);
  }

  /** The thread's preview of the doc is now `parts`; an empty list says nothing is left. */
  async write(doc: DocId, thread: string, parts: PreviewPart[], summary: string | null = null) {
    const id = previewIdOf(thread);
    const file: PreviewFile = PreviewFile.parse({
      id,
      thread,
      changeSet: thread,
      at: new Date().toISOString(),
      dev: this.device,
      summary,
      kind: "edit",
      doc,
      newDocPath: null,
      parts,
    });
    const root =
      this.privateAnurOf && this.isPrivate(doc, thread)
        ? this.privateAnurOf(doc)
        : this.anurOf(doc);
    const target = path.join(root, anurPaths.preview(doc, this.device, id));
    await mkdir(path.dirname(target), { recursive: true });
    await writeFileAtomic(target, encodePreviewFile(file));
    return file;
  }
}
