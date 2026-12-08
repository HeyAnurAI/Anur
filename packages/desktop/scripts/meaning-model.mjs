// The embedding model for search by meaning, fetched once into build/meaning/model
// (not checked in: 32 MB) at a fixed revision, each file checked by its hash.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = "Xenova/bge-small-en-v1.5";
const REVISION = "ea104dacec62c0de699686887e3f920caeb4f3e3";
const FILES = {
  "onnx/model_quantized.onnx": "6c9c6101a956d62dfb5e7190c538226c0c5bb9cb27b651234b6df063ee7dbfe4",
  "tokenizer.json": "d241a60d5e8f04cc1b2b3e9ef7a4921b27bf526d9f6050ab90f9267a1f9e5c66",
  "tokenizer_config.json": "9261e7d79b44c8195c1cada2b453e55b00aeb81e907a6664974b4d7776172ab3",
};

export const MODEL_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "build",
  "meaning",
  "model",
);

const sha256 = (b) => createHash("sha256").update(b).digest("hex");

export async function ensureMeaningModel() {
  for (const [file, want] of Object.entries(FILES)) {
    const to = path.join(MODEL_DIR, path.basename(file));
    if (existsSync(to) && sha256(readFileSync(to)) === want) continue;
    const url = `https://huggingface.co/${REPO}/resolve/${REVISION}/${file}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Couldn't fetch ${url}: ${String(res.status)}`);
    const body = Buffer.from(await res.arrayBuffer());
    if (sha256(body) !== want)
      throw new Error(`${file} from ${REPO} doesn't match its pinned hash.`);
    mkdirSync(MODEL_DIR, { recursive: true });
    writeFileSync(`${to}.part`, body);
    renameSync(`${to}.part`, to);
  }
  return MODEL_DIR;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(await ensureMeaningModel());
