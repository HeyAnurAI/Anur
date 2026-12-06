import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import {
  MEANING_MIN,
  dot,
  meaningPieces,
  nearestSections,
  pieceInput,
  type MeaningHit,
  type MeaningPiece,
} from "@anur/core";
import type { Embedder } from "./embedder.ts";
import { VectorStore } from "./store.ts";

type Piece = MeaningPiece & { hash: string };
type Doc = { mtime: number; size: number; pieces: Piece[] };
type Folder = { docs: Map<string, Doc>; list: string[]; store: VectorStore };

/** Pieces embedded in one go: small, so a search never waits long behind indexing. */
const BATCH = 8;

/**
 * Every folder's pieces and their vectors, kept up to date from the files.
 * A search reads the files' state first, so a piece whose text changed is
 * never offered; a new piece is found by its words until it's embedded.
 */
export class MeaningIndex {
  private readonly folders = new Map<string, Folder>();
  private working: Promise<void> | null = null;
  private halted = false;

  private readonly embedder: () => Embedder | null;
  private readonly storeFor: (folder: string) => Promise<VectorStore>;
  private readonly model: string;
  private readonly min: number;

  constructor(
    embedder: () => Embedder | null,
    storeFor: (folder: string) => Promise<VectorStore>,
    model: string,
    min = MEANING_MIN,
  ) {
    this.embedder = embedder;
    this.storeFor = storeFor;
    this.model = model;
    this.min = min;
  }

  /** The folder's docs (those on this Mac); its pieces get embedded in the background. */
  async folder(folder: string, docs: string[]): Promise<void> {
    const f = await this.open(folder);
    f.list = docs;
    this.kick();
  }

  /** Every folder read again for changes, then the new pieces embedded. */
  poll(): void {
    this.kick();
  }

  /** The sections closest in meaning, or null when the model isn't loaded yet. */
  async search(
    folder: string,
    query: string,
    skip: ReadonlySet<string>,
    max: number,
  ): Promise<MeaningHit[] | null> {
    const embed = this.embedder();
    const f = this.folders.get(folder);
    if (!embed || !f) return null;
    await this.read(f, folder);
    const [q] = await embed([query], true);
    if (!q) return [];
    const scored: MeaningHit[] = [];
    for (const [doc, d] of f.docs)
      for (const p of d.pieces) {
        const v = f.store.get(p.hash);
        if (v) scored.push({ doc, path: p.path, line: p.line, text: p.text, score: dot(q, v) });
      }
    this.kick();
    return nearestSections(scored, skip, max, this.min);
  }

  /** Pieces without a vector, across folders. */
  pending(): number {
    let n = 0;
    for (const f of this.folders.values())
      for (const d of f.docs.values()) n += d.pieces.filter((p) => !f.store.get(p.hash)).length;
    return n;
  }

  /**
   * Stop embedding after the batch in hand, keeping what's embedded so far:
   * a search with Anur closed then runs at once instead of behind the rest
   * (P0.5). What's left is embedded next time, by Anur or another search.
   */
  async halt(): Promise<void> {
    this.halted = true;
    await this.settled();
  }

  /** Resolves when nothing is left to embed (for tests and measuring). */
  async settled(): Promise<void> {
    while (this.working) await this.working;
  }

  private async open(folder: string): Promise<Folder> {
    let f = this.folders.get(folder);
    if (!f) {
      f = { docs: new Map(), list: [], store: await this.storeFor(folder) };
      this.folders.set(folder, f);
    }
    return f;
  }

  /** Each doc's pieces again where its file changed; docs gone are dropped. */
  private async read(f: Folder, folder: string): Promise<void> {
    const want = new Set(f.list);
    for (const doc of f.docs.keys()) if (!want.has(doc)) f.docs.delete(doc);
    for (const doc of f.list) {
      const full = path.join(folder, doc);
      const s = await stat(full).catch(() => null);
      if (!s) {
        f.docs.delete(doc);
        continue;
      }
      const was = f.docs.get(doc);
      if (was && was.mtime === s.mtimeMs && was.size === s.size) continue;
      const text = await readFile(full, "utf8").catch(() => null);
      if (text === null) {
        f.docs.delete(doc);
        continue;
      }
      const pieces = meaningPieces(text, path.basename(doc)).map((p) => ({
        ...p,
        hash: createHash("sha1")
          .update(this.model)
          .update(pieceInput(p))
          .digest("hex")
          .slice(0, 20),
      }));
      f.docs.set(doc, { mtime: s.mtimeMs, size: s.size, pieces });
    }
  }

  private kick(): void {
    if (this.halted) return;
    this.working ??= this.work().finally(() => {
      this.working = null;
    });
  }

  private async work(): Promise<void> {
    for (const [folder, f] of this.folders) {
      await this.read(f, folder);
      const embed = this.embedder();
      if (!embed) continue;
      const todo = new Map<string, Piece>();
      for (const d of f.docs.values())
        for (const p of d.pieces) if (!f.store.get(p.hash)) todo.set(p.hash, p);
      const list = [...todo.values()];
      for (let i = 0; i < list.length && !this.halted; i += BATCH) {
        const batch = list.slice(i, i + BATCH);
        const vs = await embed(batch.map(pieceInput));
        batch.forEach((p, j) => {
          const v = vs[j];
          if (v) f.store.set(p.hash, v);
        });
        // Let a search in between.
        await new Promise((r) => setImmediate(r));
      }
      const live = new Set<string>();
      for (const d of f.docs.values()) for (const p of d.pieces) live.add(p.hash);
      await f.store.save(live);
    }
  }
}
