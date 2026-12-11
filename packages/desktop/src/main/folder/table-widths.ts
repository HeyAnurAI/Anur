import { mkdir, readdir } from "node:fs/promises";
import path from "node:path";
import { ANUR_DIR, TableWidthsFile, anurPaths, mergeTableWidths, type DocId } from "@anur/core";
import { readFile } from "../../vault/anur-copy.ts";
import { writeFileAtomic } from "../../vault/anur-folder.ts";

/**
 * How wide people dragged the columns of a doc's tables, in
 * `.anur/docs/<doc>/layout/<device>.tables.json`, with the doc's other looks,
 * by the table's header row (core's tables/widths.ts). Shared by everyone on the folder: each table takes the
 * newest entry on any device. Each device writes only its own file.
 */

const TABLES = ".tables.json";

/** The most tables one device's file keeps for a doc: the oldest go first. */
const MOST = 200;

export class TableWidths {
  constructor(
    private readonly folder: string,
    private readonly device: string,
  ) {}

  private file(doc: DocId) {
    return path.join(this.folder, ANUR_DIR, anurPaths.tableWidths(doc, this.device));
  }

  private async files(doc: DocId): Promise<TableWidthsFile[]> {
    const dir = path.dirname(this.file(doc));
    const names = await readdir(dir).catch(() => [] as string[]);
    const read = await Promise.all(
      names
        .filter((n) => n.endsWith(TABLES))
        .map(async (n) => {
          try {
            const parsed = TableWidthsFile.safeParse(
              JSON.parse(await readFile(path.join(dir, n), "utf8")),
            );
            return parsed.success ? parsed.data : null;
          } catch {
            return null;
          }
        }),
    );
    return read.filter((f): f is TableWidthsFile => f !== null);
  }

  /** Each table's widths, as everyone left them. */
  async read(doc: DocId): Promise<Record<string, number[]>> {
    return mergeTableWidths(await this.files(doc));
  }

  /** Tables' widths set now; null puts a table back to the widths its text gives it, for everyone. */
  async write(doc: DocId, tables: Record<string, number[] | null>): Promise<void> {
    const all = await this.files(doc);
    const shown = mergeTableWidths(all);
    const mine = all.find((f) => f.dev === this.device)?.tables ?? {};
    const at = new Date().toISOString();
    for (const [key, widths] of Object.entries(tables)) {
      if (widths) mine[key] = { at, widths: widths.map((w) => Math.round(w)) };
      // Clearing what nobody has kept writes nothing: a header being typed is a new name at each key.
      else if (shown[key]) mine[key] = { at, cleared: true };
      else Reflect.deleteProperty(mine, key);
    }
    const kept = Object.entries(mine)
      .sort(([, a], [, b]) => (a.at < b.at ? 1 : -1))
      .slice(0, MOST);
    const out = TableWidthsFile.parse({
      v: 1,
      dev: this.device,
      tables: Object.fromEntries(kept),
    });
    await mkdir(path.dirname(this.file(doc)), { recursive: true });
    await writeFileAtomic(this.file(doc), `${JSON.stringify(out, null, 1)}\n`);
  }
}
