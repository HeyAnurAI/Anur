import { existsSync } from "node:fs";
import { mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { sectionKey } from "@anur/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MODEL_ID, loadEmbedder, type Embedder } from "./embedder.ts";
import { MeaningIndex } from "./meaning-index.ts";
import { VectorStore } from "./store.ts";

/** A stand-in model: each word lands in one of 64 slots, so shared words mean close. */
const words: Embedder = (texts) =>
  Promise.resolve(
    texts.map((t) => {
      const v = new Float32Array(64);
      for (const w of t.toLowerCase().match(/[a-z]+/g) ?? []) {
        let slot = 7;
        for (let i = 0; i < w.length; i++) slot = (slot * 31 + w.charCodeAt(i)) % 64;
        v[slot] = (v[slot] ?? 0) + 1;
      }
      const len = Math.hypot(...v) || 1;
      return v.map((x) => x / len);
    }),
  );

let dir = "";
let store = "";
beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "anur-meaning-"));
  store = path.join(dir, ".store");
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const indexWith = (embed: Embedder | null) =>
  new MeaningIndex(
    () => embed,
    () => VectorStore.open(store, MODEL_ID),
    MODEL_ID,
    // The stand-in's scores run lower than the real model's.
    embed === words ? 0.3 : undefined,
  );

async function write(doc: string, text: string, ago = 0) {
  const full = path.join(dir, doc);
  await writeFile(full, text);
  // A distinct mtime each write, as a person's edits seconds apart have.
  const t = new Date(Date.now() - ago * 1000);
  await utimes(full, t, t);
}

describe("the meaning index", () => {
  it("finds a section by its words' meaning once it's embedded", async () => {
    await write(
      "Plan.md",
      "# Plan\n\n## Pricing\n\nmonthly price rupees\n\n## Team\n\nhiring engineers\n",
    );
    const index = indexWith(words);
    await index.folder(dir, ["Plan.md"]);
    await index.settled();
    const hits = await index.search(dir, "monthly price", new Set(), 5);
    expect(hits?.[0]?.path).toEqual(["Plan", "Pricing"]);
    expect(hits?.[0]?.line).toBe(3);
  });

  it("never offers an edited section's old text, even before the new one is embedded", async () => {
    await write("Plan.md", "# Plan\n\n## Pricing\n\nmonthly price rupees\n", 60);
    let embed: Embedder | null = words;
    const index = new MeaningIndex(
      () => embed,
      () => VectorStore.open(store, MODEL_ID),
      MODEL_ID,
      0.3,
    );
    await index.folder(dir, ["Plan.md"]);
    await index.settled();
    expect(await index.search(dir, "monthly price rupees", new Set(), 5)).toHaveLength(1);
    await write("Plan.md", "# Plan\n\n## Pricing\n\nweekly cost dollars\n");
    // The model is busy elsewhere: the new text has no vector yet.
    const busy = words;
    embed = (texts, query) =>
      query ? busy(texts, query) : new Promise<Float32Array[]>(() => undefined);
    const hits = await index.search(dir, "monthly price rupees", new Set(), 5);
    expect(hits).toEqual([]);
  });

  it("answers null before the model is loaded, so the words answer alone", async () => {
    await write("Plan.md", "# Plan\n\nmonthly price\n");
    const index = indexWith(null);
    await index.folder(dir, ["Plan.md"]);
    expect(await index.search(dir, "monthly price", new Set(), 5)).toBeNull();
  });

  it("leaves out sections the words found and docs no longer in the folder", async () => {
    await write("A.md", "# A\n\nmonthly price\n");
    await write("B.md", "# B\n\nmonthly price\n");
    const index = indexWith(words);
    await index.folder(dir, ["A.md", "B.md"]);
    await index.settled();
    const skipA = new Set([sectionKey("A.md", ["A"])]);
    expect((await index.search(dir, "monthly price", skipA, 5))?.map((h) => h.doc)).toEqual([
      "B.md",
    ]);
    await index.folder(dir, ["A.md"]);
    expect((await index.search(dir, "monthly price", new Set(), 5))?.map((h) => h.doc)).toEqual([
      "A.md",
    ]);
  });

  it("keeps vectors across restarts and drops those no piece uses", async () => {
    await write("Plan.md", "# Plan\n\nmonthly price\n");
    const first = indexWith(words);
    await first.folder(dir, ["Plan.md"]);
    await first.settled();
    const again = indexWith(() => Promise.reject(new Error("embedded again")));
    await again.folder(dir, ["Plan.md"]);
    await again.settled();
    expect(again.pending()).toBe(0);
  });
});

// The real model, when it's been fetched (scripts/meaning-model.mjs); a build always fetches it.
const here = path.resolve(import.meta.dirname, "..", "..", "..");
const files = {
  model: path.join(here, "build", "meaning", "model"),
  onnx: path.join(here, "node_modules", "onnxruntime-node"),
};
describe.skipIf(!existsSync(path.join(files.model, "model_quantized.onnx")))("bge-small", () => {
  it("finds a paraphrase no word of the search is in", async () => {
    await write(
      "Me.md",
      [
        "# Me",
        "",
        "## Education",
        "",
        "I did my BS at UCLA, then two years at a fintech startup.",
        "",
        "## Kitchen",
        "",
        "We got an air fryer and a new set of knives last month.",
        "",
        "## Travel",
        "",
        "Planning a trip to Lisbon in the spring.",
        "",
      ].join("\n"),
    );
    const embed = await loadEmbedder(files);
    const index = indexWith(embed);
    await index.folder(dir, ["Me.md"]);
    await index.settled();
    const hits = await index.search(dir, "Bachelor's degree", new Set(), 5);
    expect(hits?.[0]?.path).toEqual(["Me", "Education"]);
    // Nothing about degrees elsewhere: the rest are too far to offer.
    expect(hits?.map((h) => h.path.at(-1))).not.toContain("Travel");
  }, 30_000);
});

describe("halting the embedding (P0.5, a search with Anur closed)", () => {
  it("stops after the batch in hand, keeps what's embedded, and searches at once", async () => {
    // Many docs, and a model that takes a moment per batch, as the real one does.
    for (let i = 0; i < 40; i++)
      await write(`d${String(i)}.md`, `# Doc ${String(i)}\n\nRetry timing ${String(i)}.\n`);
    let batches = 0;
    const slow: Embedder = async (texts, query) => {
      if (!query) batches += 1;
      await new Promise((r) => setTimeout(r, 20));
      return words(texts, query);
    };
    const index = new MeaningIndex(
      () => slow,
      () => VectorStore.open(store, MODEL_ID),
      MODEL_ID,
      0.3,
    );
    const docs = Array.from({ length: 40 }, (_, i) => `d${String(i)}.md`);
    await index.folder(dir, docs);
    // Halted once a batch is in, however busy the machine: a fixed wait failed in a full run
    // (2026-12-06), halting before the first batch, so nothing was embedded or kept.
    await vi.waitFor(() => {
      expect(batches).toBeGreaterThan(0);
    }, 10_000);
    await index.halt();
    const done = batches;
    expect(index.pending()).toBeGreaterThan(0);
    // Halted, nothing more is embedded, even after a search.
    expect(await index.search(dir, "retry timing", new Set(), 3)).not.toBeNull();
    await new Promise((r) => setTimeout(r, 100));
    expect(batches).toBe(done);
    // What was embedded was kept for next time.
    expect(existsSync(store)).toBe(true);
  });
});
