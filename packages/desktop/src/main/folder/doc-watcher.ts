import { type FSWatcher, watch } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { decodeDoc } from "../../vault/doc-file.ts";
import { hashBytes } from "./save-doc.ts";

/**
 * Watching each window's docs for changes made outside Anur (task 2.17): the open
 * one, and those whose page is kept behind another tab (renderer doc-alive.ts), which
 * follow their file without writing it. Each remembers the hash of the bytes Anur
 * last read or wrote, so Anur's own saves are recognised by content and never
 * reported. The folder is watched rather than the file, because an atomic save,
 * Anur's or another editor's, replaces the file it would watch.
 */

export type OutsideChange =
  | { kind: "changed"; path: string; text: string; hash: string }
  | { kind: "gone"; path: string }
  | { kind: "unreadable"; path: string; reason: string };

type Watched = {
  rel: string;
  file: string;
  hash: string;
  watcher: FSWatcher;
  timer: ReturnType<typeof setTimeout> | null;
};

/**
 * Whether a folder event may be about the doc `name`. An atomic save writes a temp file and
 * renames it over the doc: Node names the doc too, but Bun, which runs Anur Connect, names only
 * the temp (`Plan.md.3fa2c1.tmp`), as editors' swap files (`.Plan.md.swp`) also carry the
 * doc's name. A false alarm costs a read: the hash says whether anything changed.
 */
export function concerns(changed: string | null, name: string): boolean {
  return changed === null || changed.includes(name);
}

export class DocWatcher {
  private readonly byWindow = new Map<number, Map<string, Watched>>();

  constructor(
    private readonly report: (windowId: number, change: OutsideChange) => void,
    private readonly settleMs = 120,
    /** iCloud and some editors swap a file out for a moment: look again before calling it gone. */
    private readonly goneMs = 1500,
  ) {}

  /** Watch `rel` in `folder` for `windowId`, beside the other docs it keeps; `hash` is the bytes as read. */
  watch(windowId: number, folder: string, rel: string, hash: string): void {
    this.stopDoc(windowId, rel);
    const file = path.join(folder, rel);
    const name = path.basename(file);
    const watcher = watch(path.dirname(file), (_event, changed) => {
      if (!concerns(changed, name)) return;
      const w = this.byWindow.get(windowId)?.get(rel);
      if (!w) return;
      // Writes arrive as bursts of events: check once they settle.
      if (w.timer) clearTimeout(w.timer);
      w.timer = setTimeout(() => {
        w.timer = null;
        void this.check(windowId, w);
      }, this.settleMs);
    });
    const w: Watched = { rel, file, hash, watcher, timer: null };
    watcher.on("error", () => {
      if (this.byWindow.get(windowId)?.get(rel) === w) this.stopDoc(windowId, rel);
    });
    const docs = this.byWindow.get(windowId) ?? new Map<string, Watched>();
    docs.set(rel, w);
    this.byWindow.set(windowId, docs);
  }

  /** Whether `rel` is watched for `windowId`: its page is open or kept. */
  has(windowId: number, rel: string): boolean {
    return this.byWindow.get(windowId)?.has(rel) ?? false;
  }

  /** Anur read or wrote the doc: these bytes are its own. */
  setHash(windowId: number, rel: string, hash: string): void {
    const w = this.byWindow.get(windowId)?.get(rel);
    if (w) w.hash = hash;
  }

  /** Only these of the window's docs still have a page: the rest stop being watched. */
  keepOnly(windowId: number, rels: readonly string[]): void {
    for (const rel of [...(this.byWindow.get(windowId)?.keys() ?? [])])
      if (!rels.includes(rel)) this.stopDoc(windowId, rel);
  }

  /** Stop watching one doc, as when it moves or its page closes. */
  stopDoc(windowId: number, rel: string): void {
    const docs = this.byWindow.get(windowId);
    const w = docs?.get(rel);
    if (!docs || !w) return;
    if (w.timer) clearTimeout(w.timer);
    w.watcher.close();
    docs.delete(rel);
    if (docs.size === 0) this.byWindow.delete(windowId);
  }

  /** Stop watching all the window's docs, as when it closes. */
  stop(windowId: number): void {
    for (const rel of [...(this.byWindow.get(windowId)?.keys() ?? [])]) this.stopDoc(windowId, rel);
  }

  stopAll(): void {
    for (const id of [...this.byWindow.keys()]) this.stop(id);
  }

  private async check(windowId: number, w: Watched, again = false): Promise<void> {
    const watched = () => this.byWindow.get(windowId)?.get(w.rel) === w;
    if (!watched()) return;
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await readFile(w.file));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") return;
      if (again) {
        if (watched()) this.report(windowId, { kind: "gone", path: w.rel });
        return;
      }
      if (w.timer) clearTimeout(w.timer);
      w.timer = setTimeout(() => {
        w.timer = null;
        void this.check(windowId, w, true);
      }, this.goneMs);
      return;
    }
    const hash = hashBytes(bytes);
    if (hash === w.hash || !watched()) return;
    w.hash = hash;
    const doc = decodeDoc(bytes);
    if (doc.mode !== "editable") {
      this.report(windowId, {
        kind: "unreadable",
        path: w.rel,
        reason: doc.note ?? "Anur can no longer edit this doc.",
      });
      return;
    }
    this.report(windowId, { kind: "changed", path: w.rel, text: doc.text, hash });
  }
}
