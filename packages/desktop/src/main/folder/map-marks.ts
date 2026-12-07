import { readdir, rm } from "node:fs/promises";
import path from "node:path";
import {
  ANUR_DIR,
  MapMarksFile,
  anurPaths,
  mergeMarks,
  type DocId,
  type SectionMarks,
} from "@anur/core";
import { readFile } from "../../vault/anur-copy.ts";

/**
 * Each section's status, owner and priority as Anur kept them before
 * 2026-12-02, in `.anur/docs/<doc>/marks/<device>.json` by section ID; for
 * each mark the newest on any device won. Marks now live at the end of each
 * heading (heading-marks.ts): these are only read, to write them there once.
 */
export class MapMarks {
  constructor(
    private readonly folder: string,
    private readonly device: string,
  ) {}

  private dir(doc: DocId) {
    return path.join(this.folder, ANUR_DIR, path.dirname(anurPaths.marks(doc, this.device)));
  }

  async read(doc: DocId): Promise<Record<string, SectionMarks>> {
    const names = await readdir(this.dir(doc)).catch(() => [] as string[]);
    const files = await Promise.all(
      names
        .filter((n) => n.endsWith(".json"))
        .map(async (n) => {
          try {
            const parsed = MapMarksFile.safeParse(
              JSON.parse(await readFile(path.join(this.dir(doc), n), "utf8")),
            );
            return parsed.success ? parsed.data : null;
          } catch {
            return null;
          }
        }),
    );
    return mergeMarks(files.filter((f): f is MapMarksFile => f !== null));
  }

  /** Every device's marks for a doc, gone: once they're written into its headings. */
  async clear(doc: DocId): Promise<void> {
    await rm(this.dir(doc), { recursive: true, force: true });
  }
}
