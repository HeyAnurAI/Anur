import { mkdir, readdir } from "node:fs/promises";
import path from "node:path";
import {
  ANUR_DIR,
  MapMarksFile,
  anurPaths,
  MARK_KEYS,
  mergeMarks,
  type DocId,
  type SectionMarks,
} from "@anur/core";
import { writeFileAtomic } from "../../vault/anur-folder.ts";
import { readFile } from "../../vault/anur-copy.ts";

/**
 * Each section's status and its owner (map marks), in
 * `.anur/docs/<doc>/marks/<device>.json` by section ID. Each device writes only
 * its own file; for each mark the newest on any device wins.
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

  /** A section's marks, set here now; null clears one for everyone, a mark left out stays. */
  async set(
    doc: DocId,
    section: string,
    mark: { [K in keyof SectionMarks]?: SectionMarks[K] | null | undefined },
  ): Promise<void> {
    const file = path.join(this.folder, ANUR_DIR, anurPaths.marks(doc, this.device));
    let sections: MapMarksFile["sections"] = {};
    try {
      const parsed = MapMarksFile.safeParse(JSON.parse(await readFile(file, "utf8")));
      if (parsed.success) sections = parsed.data.sections;
    } catch {
      // No file yet.
    }
    const at = new Date().toISOString();
    const had = sections[section] ?? {};
    const next: Record<string, unknown> = { ...had };
    for (const k of MARK_KEYS) if (mark[k] !== undefined) next[k] = { at, value: mark[k] };
    sections[section] = next;
    const out = MapMarksFile.parse({ v: 1, dev: this.device, sections });
    await mkdir(path.dirname(file), { recursive: true });
    await writeFileAtomic(file, `${JSON.stringify(out, null, 1)}\n`);
  }
}
