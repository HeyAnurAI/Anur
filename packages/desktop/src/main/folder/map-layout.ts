import { mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { ANUR_DIR, MapOffsetsFile, anurPaths, mergeOffsets, type DocId } from "@anur/core";
import { writeFileAtomic } from "../../vault/anur-folder.ts";
import { readFile } from "../../vault/anur-copy.ts";

/**
 * How far people moved boxes on a doc's map from where the layout puts them
 * (task 7), in `.anur/docs/<doc>/layout/<device>.offsets.json`, by box ID.
 * Shared by everyone on the folder: each box takes the newest entry on any
 * device. Each device writes only its own file.
 */

type Offset = { x: number; y: number };

const OFFSETS = ".offsets.json";

export class MapLayouts {
  constructor(
    private readonly folder: string,
    private readonly device: string,
  ) {}

  private dir(doc: DocId) {
    return path.join(this.folder, ANUR_DIR, path.dirname(anurPaths.layout(doc, this.device)));
  }

  private async files(doc: DocId): Promise<MapOffsetsFile[]> {
    const names = await readdir(this.dir(doc)).catch(() => [] as string[]);
    const read = await Promise.all(
      names
        .filter((n) => n.endsWith(OFFSETS))
        .map(async (n) => {
          try {
            const parsed = MapOffsetsFile.safeParse(
              JSON.parse(await readFile(path.join(this.dir(doc), n), "utf8")),
            );
            return parsed.success ? parsed.data : null;
          } catch {
            return null;
          }
        }),
    );
    return read.filter((f): f is MapOffsetsFile => f !== null);
  }

  /** Each moved box's offset, as everyone left it. */
  async read(doc: DocId): Promise<Record<string, Offset>> {
    return mergeOffsets(await this.files(doc));
  }

  /** Boxes moved to `offsets` now; null puts a box back in the layout for everyone. */
  async write(doc: DocId, offsets: Record<string, Offset | null>): Promise<void> {
    const file = path.join(this.folder, ANUR_DIR, anurPaths.layout(doc, this.device));
    let boxes: MapOffsetsFile["boxes"] = {};
    try {
      const parsed = MapOffsetsFile.safeParse(JSON.parse(await readFile(file, "utf8")));
      if (parsed.success) boxes = parsed.data.boxes;
    } catch {
      // No file yet.
    }
    const at = new Date().toISOString();
    for (const [id, p] of Object.entries(offsets))
      boxes[id] =
        p === null ? { at, cleared: true } : { at, x: Math.round(p.x), y: Math.round(p.y) };
    const out = MapOffsetsFile.parse({ v: 2, dev: this.device, boxes });
    await mkdir(path.dirname(file), { recursive: true });
    await writeFileAtomic(file, `${JSON.stringify(out, null, 1)}\n`);
    // Places kept before offsets (whole-map spots, in `<device>.json`) mean nothing to
    // this layout. The folder's other looks (`<device>.ink.json`, `.tables.json`) stay.
    const old = (await readdir(this.dir(doc)).catch(() => [] as string[])).filter((n) =>
      /^[^.]+\.json$/.test(n),
    );
    await Promise.all(old.map((n) => rm(path.join(this.dir(doc), n), { force: true })));
  }
}
