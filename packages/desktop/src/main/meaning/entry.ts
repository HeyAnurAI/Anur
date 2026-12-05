import { createHash } from "node:crypto";
import path from "node:path";
import { MODEL_ID, loadEmbedder, type Embedder } from "./embedder.ts";
import { MeaningIndex } from "./meaning-index.ts";
import type { FromMeaning, ToMeaning } from "./protocol.ts";
import { VectorStore } from "./store.ts";

/**
 * The meaning process: a utilityProcess that embeds each folder's sections in
 * the background and answers searches by meaning, so the model never runs in
 * main and a search never waits on indexing.
 */
const port = process.parentPort;
let embedder: Embedder | null = null;
let storeDir = "";
const index = new MeaningIndex(
  () => embedder,
  (folder) =>
    VectorStore.open(
      path.join(storeDir, createHash("sha1").update(folder).digest("hex").slice(0, 16)),
      MODEL_ID,
    ),
  MODEL_ID,
);

/** Files edited since: picked up a few seconds later. */
setInterval(() => {
  index.poll();
}, 5_000).unref();

port.on("message", (e: { data: ToMeaning }) => {
  const m = e.data;
  if (m.type === "start") {
    storeDir = m.store;
    loadEmbedder(m.files).then(
      (loaded) => {
        embedder = loaded;
        index.poll();
      },
      (err: unknown) => {
        console.error("Search by meaning is off: the model didn't load.", err);
      },
    );
  } else if (m.type === "folder") {
    void index.folder(m.folder, m.docs);
  } else {
    index.search(m.folder, m.query, new Set(m.skip), m.max).then(
      (hits) => {
        port.postMessage({ type: "found", id: m.id, hits } satisfies FromMeaning);
      },
      (err: unknown) => {
        console.error("A search by meaning failed:", err);
        port.postMessage({ type: "found", id: m.id, hits: null } satisfies FromMeaning);
      },
    );
  }
});
