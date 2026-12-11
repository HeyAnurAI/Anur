import { mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { ANUR_DIR, anurPaths, type DocId } from "@anur/core";
import { writeFileAtomic } from "../../vault/anur-folder.ts";
import { readFile } from "../../vault/anur-copy.ts";

/**
 * Pen strokes drawn on a doc's map, in `.anur/docs/<doc>/layout/<device>.ink.json`,
 * with the doc's other looks. Each device writes its own file, so two Macs never
 * fight over one; erasing someone else's stroke is kept as an erased ID in your
 * own file. A stroke is anchored to the box it was drawn nearest, so it moves
 * with that box.
 *
 * Before 2026-12-10 they were in `docs/<doc>/ink/<device>.json`. Those are still
 * read, and a device's own moves to the new place the next time it draws.
 */

export const InkStroke = z.object({
  id: z.string().max(64),
  /** The box it belongs to (a section or thread ID), or null: placed on the map itself. */
  anchor: z.string().max(200).nullable(),
  /** Points, relative to the anchor box's centre (or the map's origin). */
  pts: z.array(z.tuple([z.number(), z.number()])).max(5000),
  color: z.string().max(32),
});
export type InkStroke = z.infer<typeof InkStroke>;

const INK = ".ink.json";

const InkFile = z.object({
  strokes: z.array(InkStroke).max(2000),
  erased: z.array(z.string().max(64)).max(10000),
});
type InkFile = z.infer<typeof InkFile>;

export class MapInk {
  constructor(
    private readonly folder: string,
    private readonly device: string,
  ) {}

  private mine(doc: DocId) {
    return path.join(this.folder, ANUR_DIR, anurPaths.ink(doc, this.device));
  }

  private mineBefore(doc: DocId) {
    return path.join(this.folder, ANUR_DIR, anurPaths.inkBefore(doc, this.device));
  }

  private async file(p: string): Promise<InkFile> {
    try {
      const parsed = InkFile.safeParse(JSON.parse(await readFile(p, "utf8")));
      return parsed.success ? parsed.data : { strokes: [], erased: [] };
    } catch {
      return { strokes: [], erased: [] };
    }
  }

  /** Every device's ink files for the doc, in the looks folder and where ink was before. */
  private async all(doc: DocId): Promise<InkFile[]> {
    const from = async (dir: string, ending: string) => {
      const names = await readdir(dir).catch(() => [] as string[]);
      return Promise.all(
        names.filter((n) => n.endsWith(ending)).map((n) => this.file(path.join(dir, n))),
      );
    };
    const [now, before] = await Promise.all([
      from(path.dirname(this.mine(doc)), INK),
      from(path.dirname(this.mineBefore(doc)), ".json"),
    ]);
    return [...before, ...now];
  }

  /** Every device's strokes, less any a device erased. */
  async read(doc: DocId): Promise<InkStroke[]> {
    const files = await this.all(doc);
    const erased = new Set(files.flatMap((f) => f.erased));
    const seen = new Set<string>();
    return files
      .flatMap((f) => f.strokes)
      .filter((s) => !erased.has(s.id) && !seen.has(s.id) && seen.add(s.id));
  }

  /** New strokes from this device, and strokes (anyone's) erased here. */
  async change(doc: DocId, add: InkStroke[], erase: string[]): Promise<void> {
    // This device's own ink, from before the move too, which then goes.
    const [before, now] = await Promise.all([
      this.file(this.mineBefore(doc)),
      this.file(this.mine(doc)),
    ]);
    const gone = new Set(erase);
    const had = new Map([...before.strokes, ...now.strokes].map((s) => [s.id, s]));
    const next: InkFile = {
      strokes: [...[...had.values()].filter((s) => !gone.has(s.id)), ...add].slice(-2000),
      erased: [...new Set([...before.erased, ...now.erased, ...erase])].slice(-10000),
    };
    await mkdir(path.dirname(this.mine(doc)), { recursive: true });
    await writeFileAtomic(this.mine(doc), JSON.stringify(next));
    await rm(this.mineBefore(doc), { force: true });
  }
}
