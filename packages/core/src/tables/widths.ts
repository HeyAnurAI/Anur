import { z } from "zod";
import { DeviceId } from "../ids.ts";

/**
 * `docs/<doc>/layout/<device>.tables.json`: how wide people dragged a table's
 * columns on the page. A Markdown table has no place for a width, so it is
 * kept beside the doc, as a moved box's place is, never in the file. Shared:
 * for each table the newest entry on any device wins, and a cleared one puts
 * the table back to the widths its text gives it. Each device writes only its
 * own file, so Git never merges two people's edits to one.
 *
 * A table is known by its header row (`tableKey`): the doc has no other name
 * for it. Two tables with the same headers share their widths.
 */
const At = z.iso.datetime({ precision: 3 });
/** A column's width in CSS pixels, within what a page can show. */
export const MIN_COLUMN = 48;
export const MAX_COLUMN = 2000;
export const ColumnWidths = z.array(z.number().min(MIN_COLUMN).max(MAX_COLUMN)).min(1).max(64);
export const TableWidthsFile = z.object({
  v: z.literal(1),
  dev: DeviceId,
  tables: z.record(
    z.string(),
    z.union([
      z.object({ at: At, widths: ColumnWidths }).strict(),
      z.object({ at: At, cleared: z.literal(true) }).strict(),
    ]),
  ),
});
export type TableWidthsFile = z.infer<typeof TableWidthsFile>;

/** The longest key kept: a table of many long headers is known by the start of them. */
export const TABLE_KEY_MAX = 400;

/** The name a table's widths are kept under: its header cells, in order. */
export function tableKey(header: readonly string[]): string {
  return header
    .map((cell) => cell.trim())
    .join(" | ")
    .slice(0, TABLE_KEY_MAX);
}

/** Each table's widths across devices' files: the newest entry wins; a cleared one leaves none. */
export function mergeTableWidths(files: readonly TableWidthsFile[]): Record<string, number[]> {
  const newest = new Map<string, TableWidthsFile["tables"][string]>();
  for (const f of files)
    for (const [key, e] of Object.entries(f.tables)) {
      const had = newest.get(key);
      if (!had || had.at < e.at) newest.set(key, e);
    }
  const out: Record<string, number[]> = {};
  for (const [key, e] of newest) if ("widths" in e) out[key] = e.widths;
  return out;
}

/**
 * A table's widths after its columns changed: `from` says, for each column
 * now, which column it was, or null for a new one, which takes `fresh`.
 */
export function carryWidths(
  widths: readonly number[],
  from: readonly (number | null)[],
  fresh: number,
): number[] {
  return from.map((i) => (i === null ? fresh : (widths[i] ?? fresh)));
}
