import { anur } from "../../bridge.ts";

/**
 * Table widths on their way to `.anur/`: kept a moment and sent together, so a
 * header being typed, which renames its table at each key, is one write of
 * where it ended. Where widths can't be kept (the web map), nothing is said:
 * the table keeps its size until the page is closed.
 */
const WAIT_MS = 400;

type Waiting = { text: string; tables: Record<string, number[] | null>; timer: number };
const waiting = new Map<string, Waiting>();

export function saveWidths(
  path: string,
  text: string,
  tables: Readonly<Record<string, readonly number[] | null>>,
) {
  const had = waiting.get(path);
  if (had) window.clearTimeout(had.timer);
  const all = { ...had?.tables };
  for (const [key, widths] of Object.entries(tables)) all[key] = widths ? [...widths] : null;
  const timer = window.setTimeout(() => {
    waiting.delete(path);
    void anur.call("table:set-widths", { path, text, tables: all }).catch(() => undefined);
  }, WAIT_MS);
  waiting.set(path, { text, tables: all, timer });
}
