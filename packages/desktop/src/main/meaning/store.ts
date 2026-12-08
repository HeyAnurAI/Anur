import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * A folder's vectors on this Mac, by the hash of the text they came from, so
 * an unchanged piece is never embedded twice. In the app's data, never in
 * `.anur/`: derived, and two models' vectors don't compare.
 */
export class VectorStore {
  private readonly vectors = new Map<string, Float32Array>();
  private dirty = false;

  private readonly dir: string;
  private readonly model: string;

  private constructor(dir: string, model: string) {
    this.dir = dir;
    this.model = model;
  }

  static async open(dir: string, model: string): Promise<VectorStore> {
    const s = new VectorStore(dir, model);
    try {
      const head = JSON.parse(await readFile(path.join(dir, "vectors.json"), "utf8")) as {
        model: string;
        dims: number;
        hashes: string[];
      };
      if (head.model !== model) return s;
      const raw = await readFile(path.join(dir, "vectors.f32"));
      const all = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
      if (all.length !== head.hashes.length * head.dims) return s;
      head.hashes.forEach((h, i) => {
        s.vectors.set(h, all.slice(i * head.dims, (i + 1) * head.dims));
      });
    } catch {
      // None yet, or unreadable: built again.
    }
    return s;
  }

  get(hash: string): Float32Array | undefined {
    return this.vectors.get(hash);
  }

  set(hash: string, v: Float32Array): void {
    this.vectors.set(hash, v);
    this.dirty = true;
  }

  get size(): number {
    return this.vectors.size;
  }

  /** Writes what's kept, dropping vectors no piece uses now. */
  async save(live: ReadonlySet<string>): Promise<void> {
    for (const h of this.vectors.keys())
      if (!live.has(h)) {
        this.vectors.delete(h);
        this.dirty = true;
      }
    if (!this.dirty) return;
    this.dirty = false;
    const hashes = [...this.vectors.keys()];
    const dims = this.vectors.values().next().value?.length ?? 0;
    const all = new Float32Array(hashes.length * dims);
    hashes.forEach((h, i) => {
      all.set(this.vectors.get(h) ?? new Float32Array(dims), i * dims);
    });
    await mkdir(this.dir, { recursive: true });
    await writeFile(path.join(this.dir, "vectors.f32.part"), Buffer.from(all.buffer));
    await writeFile(
      path.join(this.dir, "vectors.json.part"),
      JSON.stringify({ model: this.model, dims, hashes }),
    );
    await rename(path.join(this.dir, "vectors.f32.part"), path.join(this.dir, "vectors.f32"));
    await rename(path.join(this.dir, "vectors.json.part"), path.join(this.dir, "vectors.json"));
  }
}
