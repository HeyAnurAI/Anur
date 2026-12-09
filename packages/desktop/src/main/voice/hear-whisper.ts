import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { Tokenizer } from "@huggingface/tokenizers";
import type * as Ort from "onnxruntime-node";
import { fetchTo, has } from "./fetch-to.ts";
import { spoken } from "./hear-moonshine.ts";
import type { HearingPart } from "./parts.ts";
import { TURN_FILES, TURN_FROM } from "./voice-files.ts";

const RATE = 16_000;
const N_FFT = 400;
const HOP = 160;
const MELS = 80;
const FRAMES = 3000;
const BINS = N_FFT / 2 + 1;

const hzToMel = (f: number) =>
  f < 1000 ? f / (200 / 3) : 15 + Math.log(f / 1000) / (Math.log(6.4) / 27);
const melToHz = (m: number) =>
  m < 15 ? (200 / 3) * m : 1000 * Math.exp((Math.log(6.4) / 27) * (m - 15));

/** Whisper's eighty mel bands over the spectrum's bins: each a triangle, where it isn't nothing. */
const FILTERS = Array.from({ length: MELS }, (_, m) => {
  const at = (i: number) => melToHz((hzToMel(RATE / 2) * i) / (MELS + 1));
  const [lo, mid, hi] = [at(m), at(m + 1), at(m + 2)];
  const w: number[] = [];
  let from = -1;
  for (let k = 0; k < BINS; k++) {
    const f = (k * RATE) / N_FFT;
    const v = Math.max(0, Math.min((f - lo) / (mid - lo), (hi - f) / (hi - mid))) * (2 / (hi - lo));
    if (v <= 0) continue;
    if (from < 0) from = k;
    w.push(v);
  }
  return { from: Math.max(0, from), w: Float32Array.from(w) };
});
const WINDOW = Float32Array.from(
  { length: N_FFT },
  (_, n) => 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / N_FFT),
);
const COS = new Float32Array(BINS * N_FFT);
const SIN = new Float32Array(BINS * N_FFT);
for (let k = 0; k < BINS; k++)
  for (let n = 0; n < N_FFT; n++) {
    COS[k * N_FFT + n] = Math.cos((2 * Math.PI * k * n) / N_FFT);
    SIN[k * N_FFT + n] = Math.sin((2 * Math.PI * k * n) / N_FFT);
  }

/**
 * Sound as Whisper takes it: thirty seconds of log-mel spectrum, eighty bands
 * by three thousand frames. Only the frames with sound in them are worked out;
 * the quiet after it is the same value throughout.
 */
export function logMel(pcm: Float32Array): Float32Array {
  const len = Math.min(pcm.length, RATE * 30);
  const mel = new Float32Array(MELS * FRAMES).fill(-10);
  // The sound mirrored at its start, as Whisper pads it.
  const at = (i: number) => {
    const j = i < 0 ? -i : i;
    return j < len ? (pcm[j] ?? 0) : 0;
  };
  const frames = Math.min(FRAMES, Math.ceil((len + N_FFT / 2) / HOP));
  const frame = new Float32Array(N_FFT);
  const power = new Float32Array(BINS);
  let max = -10;
  for (let t = 0; t < frames; t++) {
    const start = t * HOP - N_FFT / 2;
    for (let n = 0; n < N_FFT; n++) frame[n] = at(start + n) * (WINDOW[n] ?? 0);
    for (let k = 0; k < BINS; k++) {
      let re = 0;
      let im = 0;
      const o = k * N_FFT;
      for (let n = 0; n < N_FFT; n++) {
        const x = frame[n] ?? 0;
        re += x * (COS[o + n] ?? 0);
        im -= x * (SIN[o + n] ?? 0);
      }
      power[k] = re * re + im * im;
    }
    for (let m = 0; m < MELS; m++) {
      const f = FILTERS[m];
      if (!f) continue;
      let sum = 0;
      for (let i = 0; i < f.w.length; i++) sum += (f.w[i] ?? 0) * (power[f.from + i] ?? 0);
      const v = Math.log10(Math.max(sum, 1e-10));
      mel[m * FRAMES + t] = v;
      if (v > max) max = v;
    }
  }
  for (let i = 0; i < mel.length; i++) mel[i] = (Math.max(mel[i] ?? -10, max - 8) + 4) / 4;
  return mel;
}

type Generation = {
  decoder_start_token_id: number;
  forced_decoder_ids?: [number, number][];
  suppress_tokens?: number[];
  begin_suppress_tokens?: number[];
  eos_token_id: number;
};

async function load(dir: string, onnx: string): Promise<(pcm: Float32Array) => Promise<string>> {
  const ort = createRequire(import.meta.url)(onnx) as typeof Ort;
  const opts = { intraOpNumThreads: 4, interOpNumThreads: 1 };
  const [enc, dec, json, config, generation] = await Promise.all([
    ort.InferenceSession.create(path.join(dir, "onnx/encoder_model_quantized.onnx"), opts),
    ort.InferenceSession.create(path.join(dir, "onnx/decoder_model_merged_quantized.onnx"), opts),
    readFile(path.join(dir, "tokenizer.json"), "utf8"),
    readFile(path.join(dir, "tokenizer_config.json"), "utf8"),
    readFile(path.join(dir, "generation_config.json"), "utf8"),
  ]);
  const tokenizer = new Tokenizer(JSON.parse(json) as object, JSON.parse(config) as object);
  const gen = JSON.parse(generation) as Generation;
  // English only, and plain words: the model's own start, then "no timestamps".
  const start = [gen.decoder_start_token_id, ...(gen.forced_decoder_ids ?? []).map((x) => x[1])];
  const never = new Set(gen.suppress_tokens ?? []);
  const notFirst = new Set(gen.begin_suppress_tokens ?? []);
  const pasts = dec.inputNames.filter((n) => n.startsWith("past_key_values."));
  const meta = dec.inputMetadata as readonly { name: string; shape?: readonly unknown[] }[];
  const empty = (name: string) => {
    const shape = meta.find((m) => m.name === name)?.shape ?? [1, 12, 0, 64];
    return new ort.Tensor(
      "float32",
      new Float32Array(0),
      shape.map((x, i) => (typeof x === "number" ? x : i === 0 ? 1 : 0)),
    );
  };
  const output = enc.outputNames[0] ?? "last_hidden_state";

  return async (pcm) => {
    const heard = (
      await enc.run({ input_features: new ort.Tensor("float32", logMel(pcm), [1, MELS, FRAMES]) })
    )[output];
    if (!heard) return "";
    let past: Record<string, Ort.Tensor> = Object.fromEntries(pasts.map((n) => [n, empty(n)]));
    const ids: number[] = [];
    let feed = start;
    // About six word-pieces a second is as fast as anyone speaks.
    const most = Math.ceil((pcm.length / RATE) * 6.5) + 6;
    for (let step = 0; step < most; step++) {
      const out = await dec.run({
        ...past,
        encoder_hidden_states: heard,
        input_ids: new ort.Tensor("int64", BigInt64Array.from(feed.map((x) => BigInt(x))), [
          1,
          feed.length,
        ]),
        use_cache_branch: new ort.Tensor("bool", [step > 0], [1]),
      });
      const logits = out.logits;
      if (!logits) break;
      const all = logits.data as Float32Array;
      const vocab = logits.dims[2] ?? 0;
      const off = ((logits.dims[1] ?? 1) - 1) * vocab;
      let best = -1;
      let top = -Infinity;
      for (let i = 0; i < vocab; i++) {
        if (never.has(i) || (step === 0 && notFirst.has(i))) continue;
        const v = all[off + i] ?? -Infinity;
        if (v > top) {
          top = v;
          best = i;
        }
      }
      if (best < 0 || best === gen.eos_token_id) break;
      ids.push(best);
      feed = [best];
      const next: Record<string, Ort.Tensor> = {};
      for (const n of pasts) {
        const kept =
          step > 0 && n.includes("encoder")
            ? past[n]
            : out[n.replace("past_key_values", "present")];
        if (kept) next[n] = kept;
      }
      past = next;
    }
    return tokenizer.decode(ids, { skip_special_tokens: true }).trim();
  };
}

/**
 * Whisper small, English (249 MB, MIT), on the ONNX runtime the app already
 * has: what a turn is acted on. Chosen on the founder's own recordings,
 * 2026-12-09: about 2 lines in 39 wrong where Moonshine base had about 9, and
 * every short command right. It hears a whole stretch at once, so `soFar` is
 * told once, at the end; captions on the way are Moonshine's.
 */
export function whisperSmall(onnx: string): HearingPart {
  let loaded: Promise<(pcm: Float32Array) => Promise<string>> | null = null;
  const at = (dir: string) => path.join(dir, "whisper-small-en");
  return {
    name: "whisper-small.en",
    ready: async (dir, fetching, stop) => {
      const missing: string[] = [];
      for (const f of TURN_FILES) if (!(await has(path.join(at(dir), f)))) missing.push(f);
      if (missing.length) fetching();
      for (const f of missing) await fetchTo(TURN_FROM + f, path.join(at(dir), f), undefined, stop);
    },
    warm: async (dir) => {
      loaded ??= load(at(dir), onnx);
      // A second of nothing, heard once: the first run is the slow one.
      await (
        await loaded
      )(new Float32Array(RATE));
    },
    hear: async (dir, pcm, soFar) => {
      // Given only quiet, Whisper makes words up ("Thank you."): nothing said is nothing heard.
      if (spoken(pcm).length < RATE / 5) return "";
      loaded ??= load(at(dir), onnx);
      // All of the sound, not only its loud stretch: a sentence's last word is often its quietest,
      // and cutting to the loud part dropped it ("and fit it to the", 2026-12-09).
      const words = await (await loaded)(pcm);
      soFar?.(words);
      return words;
    },
  };
}
