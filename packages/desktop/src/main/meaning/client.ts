import path from "node:path";
import type { MeaningHit } from "@anur/core";
import { utilityProcess, type UtilityProcess } from "electron";
import type { MeaningFiles } from "./embedder.ts";
import type { FromMeaning, ToMeaning } from "./protocol.ts";

/** The meaning process's entry, built beside main's own. */
export const meaningEntry = (mainDir: string) => path.join(mainDir, "meaning-process.js");

export type SearchTiming = {
  by: "meaning" | "words";
  why: "found" | "late" | "not_indexed" | "not_ready";
  ms: number;
};

/** Longest a search waits for meaning hits before answering with its words alone. */
const WAIT_MS = 1_000;

/**
 * Main's side of the meaning process: started with the first folder,
 * restarted on the next message if it stops. A search that can't be answered
 * in time gets null, and the words answer alone.
 */
export class MeaningProcess {
  private proc: UtilityProcess | null = null;
  private next = 1;
  private readonly waiting = new Map<number, (hits: MeaningHit[] | null) => void>();
  private readonly folders = new Map<string, string[]>();
  /** Each search's outcome and time, for the perf events. */
  onSearch: (r: SearchTiming) => void = () => undefined;

  constructor(
    private readonly entry: string,
    private readonly files: MeaningFiles,
    private readonly store: string,
  ) {}

  /** A folder's docs on this Mac, to embed in the background. */
  folder(folder: string, docs: string[]): void {
    const was = this.folders.get(folder);
    if (was && was.join("\n") === docs.join("\n")) return;
    this.folders.set(folder, docs);
    this.post({ type: "folder", folder, docs });
  }

  nearest(
    folder: string,
    query: string,
    skip: string[],
    max: number,
  ): Promise<MeaningHit[] | null> {
    const started = performance.now();
    const told = (why: SearchTiming["why"]) => {
      this.onSearch({
        by: why === "found" ? "meaning" : "words",
        why,
        ms: Math.round(performance.now() - started),
      });
    };
    if (!this.folders.has(folder)) {
      told("not_indexed");
      return Promise.resolve(null);
    }
    const id = this.next++;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        told("late");
        resolve(null);
      }, WAIT_MS);
      this.waiting.set(id, (hits) => {
        clearTimeout(timer);
        told(hits ? "found" : "not_ready");
        resolve(hits);
      });
      this.post({ type: "search", id, folder, query, skip, max });
    });
  }

  stop(): void {
    this.proc?.kill();
    this.proc = null;
  }

  private post(m: ToMeaning): void {
    this.process().postMessage(m);
  }

  private process(): UtilityProcess {
    if (this.proc) return this.proc;
    const proc = utilityProcess.fork(this.entry, [], {
      serviceName: "Anur meaning",
      stdio: "pipe",
    });
    proc.stdout?.on("data", (d: Buffer) => {
      process.stdout.write(`[meaning] ${d.toString()}`);
    });
    proc.stderr?.on("data", (d: Buffer) => {
      process.stderr.write(`[meaning] ${d.toString()}`);
    });
    proc.on("message", (m: FromMeaning) => {
      this.waiting.get(m.id)?.(m.hits);
      this.waiting.delete(m.id);
    });
    proc.on("exit", () => {
      if (this.proc !== proc) return;
      this.proc = null;
      for (const done of this.waiting.values()) done(null);
      this.waiting.clear();
    });
    this.proc = proc;
    proc.postMessage({ type: "start", files: this.files, store: this.store } satisfies ToMeaning);
    // A restarted process learns the folders again.
    for (const [folder, docs] of this.folders)
      proc.postMessage({ type: "folder", folder, docs } satisfies ToMeaning);
    return proc;
  }
}
