import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { Tokenizer } from "@huggingface/tokenizers";
import type * as Ort from "onnxruntime-node";

/**
 * bge-small-en-v1.5 (q8), run with the ONNX runtime: text in, one normalised
 * vector out per text. Chosen by measured quality (vault: LongMemEval,
 * "Which model").
 */
export const MODEL_ID = "bge-small-en-v1.5-q8";
/** bge's instruction for a query; what's searched goes in as it is. */
const QUERY = "Represent this sentence for searching relevant passages: ";
const MAX_TOKENS = 512;

export type Embedder = (texts: string[], query?: boolean) => Promise<Float32Array[]>;

export type MeaningFiles = { model: string; onnx: string };

type Encoded = { ids: number[] };

export async function loadEmbedder(files: MeaningFiles): Promise<Embedder> {
  // Loaded from its own folder: the app bundles its code, but not a native library.
  const ort = createRequire(import.meta.url)(files.onnx) as typeof Ort;
  const [json, config] = await Promise.all(
    ["tokenizer.json", "tokenizer_config.json"].map(
      async (f) => JSON.parse(await readFile(path.join(files.model, f), "utf8")) as object,
    ),
  );
  const tokenizer = new Tokenizer(json ?? {}, config ?? {});
  // Two threads: indexing runs beside the person's work, never in its way.
  const session = await ort.InferenceSession.create(
    path.join(files.model, "model_quantized.onnx"),
    {
      intraOpNumThreads: 2,
      interOpNumThreads: 1,
    },
  );
  const sep = (tokenizer.encode("") as Encoded).ids.at(-1) ?? 102;

  return async (texts, query = false) => {
    if (texts.length === 0) return [];
    const ids = texts.map((t) => {
      const all = (tokenizer.encode(query ? QUERY + t : t) as Encoded).ids;
      return all.length <= MAX_TOKENS ? all : [...all.slice(0, MAX_TOKENS - 1), sep];
    });
    const width = Math.max(...ids.map((i) => i.length));
    const n = ids.length * width;
    const input = new BigInt64Array(n);
    const mask = new BigInt64Array(n);
    ids.forEach((row, r) => {
      row.forEach((id, c) => {
        input[r * width + c] = BigInt(id);
        mask[r * width + c] = 1n;
      });
    });
    const feeds: Record<string, Ort.Tensor> = {
      input_ids: new ort.Tensor("int64", input, [ids.length, width]),
      attention_mask: new ort.Tensor("int64", mask, [ids.length, width]),
    };
    if (session.inputNames.includes("token_type_ids"))
      feeds.token_type_ids = new ort.Tensor("int64", new BigInt64Array(n), [ids.length, width]);
    const out = (await session.run(feeds)).last_hidden_state;
    if (!out) throw new Error("The model gave no last_hidden_state.");
    const data = out.data as Float32Array;
    const dims = out.dims[2] ?? 0;
    // The first token's vector (bge's CLS pooling), normalised.
    return ids.map((_, r) => {
      const v = data.slice(r * width * dims, r * width * dims + dims);
      let len = 0;
      for (const x of v) len += x * x;
      len = Math.sqrt(len) || 1;
      for (let i = 0; i < v.length; i++) v[i] = (v[i] ?? 0) / len;
      return v;
    });
  };
}
