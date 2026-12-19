/**
 * Narration's timing. Anur's voice gives one WAV per line and no word timings.
 * A beat is spoken whole, so it sounds like one sentence, and its length is
 * shared among its chunks by how much each says. Pure: bytes in, bytes and
 * seconds out.
 */
import { WORDS_PER_SECOND, words, type Beat } from "./script.ts";

export type WavFormat = {
  /** 1 PCM, 3 float, 0xFFFE extensible. */
  format: number;
  channels: number;
  sampleRate: number;
  bitsPerSample: number;
  blockAlign: number;
  byteRate: number;
};
export type Wav = { fmt: WavFormat; fmtChunk: Uint8Array; data: Uint8Array };

const ascii = (b: Uint8Array, at: number) => String.fromCharCode(...b.subarray(at, at + 4));

/** Reads a WAV's format and samples, skipping any chunks before `data`. */
export function readWav(bytes: Uint8Array): Wav {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 12 || ascii(bytes, 0) !== "RIFF" || ascii(bytes, 8) !== "WAVE")
    throw new Error("The voice gave something that isn't a WAV file.");
  let fmt: WavFormat | null = null;
  let fmtChunk: Uint8Array | null = null;
  for (let at = 12; at + 8 <= bytes.length;) {
    const id = ascii(bytes, at);
    const size = v.getUint32(at + 4, true);
    const body = at + 8;
    if (id === "fmt " && size >= 16) {
      fmtChunk = bytes.slice(body, body + size);
      fmt = {
        format: v.getUint16(body, true),
        channels: v.getUint16(body + 2, true),
        sampleRate: v.getUint32(body + 4, true),
        byteRate: v.getUint32(body + 8, true),
        blockAlign: v.getUint16(body + 12, true),
        bitsPerSample: v.getUint16(body + 14, true),
      };
    } else if (id === "data") {
      if (!fmt || !fmtChunk) break;
      // A streamed WAV may leave the size unset; the rest of the file is the samples then.
      const end = Math.min(bytes.length, body + size);
      const whole = end - body - ((end - body) % fmt.blockAlign);
      return { fmt, fmtChunk, data: bytes.subarray(body, body + whole) };
    }
    at = body + size + (size % 2);
  }
  throw new Error("The voice's WAV file has no sound in it.");
}

/** A WAV's length in seconds. */
export function wavSeconds(bytes: Uint8Array): number {
  const w = readWav(bytes);
  return w.fmt.byteRate ? w.data.length / w.fmt.byteRate : 0;
}

/** The pauses narration leaves: between chunks of a beat, and between beats. */
export type Gaps = { chunk: number; beat: number };
export const GAPS: Gaps = { chunk: 0.25, beat: 0.6 };
/** Spoken whole, a beat has its own pauses inside: only the one between beats is added. */
export const SPOKEN_GAPS: Gaps = { chunk: 0, beat: 0.6 };

/** A WAV file from a format block and its samples, in order. */
function writeWav(fmtChunk: Uint8Array, parts: Uint8Array[]): Uint8Array {
  const dataSize = parts.reduce((n, p) => n + p.length, 0);
  const fmtSize = fmtChunk.length;
  const out = new Uint8Array(12 + 8 + fmtSize + (fmtSize % 2) + 8 + dataSize);
  const v = new DataView(out.buffer);
  const put = (at: number, s: string) => {
    for (let i = 0; i < 4; i++) out[at + i] = s.charCodeAt(i);
  };
  put(0, "RIFF");
  v.setUint32(4, out.length - 8, true);
  put(8, "WAVE");
  put(12, "fmt ");
  v.setUint32(16, fmtSize, true);
  out.set(fmtChunk, 20);
  let at = 20 + fmtSize + (fmtSize % 2);
  put(at, "data");
  v.setUint32(at + 4, dataSize, true);
  at += 8;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/**
 * A line without the quiet before and after it, but for `keep` seconds each
 * side: the voice leaves most of a second after every line. 16-bit and float
 * sound only; any other comes back as it was.
 */
export function trimQuiet(bytes: Uint8Array, keep = 0.06): Uint8Array {
  const w = readWav(bytes);
  const { blockAlign, bitsPerSample, format, sampleRate } = w.fmt;
  const v = new DataView(w.data.buffer, w.data.byteOffset, w.data.byteLength);
  const pcm16 = (format === 1 || format === 0xfffe) && bitsPerSample === 16;
  const float = format === 3 && bitsPerSample === 32;
  if (!pcm16 && !float) return bytes;
  const frames = w.data.length / blockAlign;
  // Louder than a hundredth of full scale, on any channel.
  const loud = (f: number) => {
    for (let at = f * blockAlign; at < (f + 1) * blockAlign; at += bitsPerSample / 8)
      if (Math.abs(pcm16 ? v.getInt16(at, true) / 32768 : v.getFloat32(at, true)) > 0.01)
        return true;
    return false;
  };
  let from = 0;
  while (from < frames && !loud(from)) from++;
  if (from === frames) return bytes;
  let to = frames - 1;
  while (to > from && !loud(to)) to--;
  const pad = Math.round(keep * sampleRate);
  const a = Math.max(0, from - pad);
  const b = Math.min(frames, to + 1 + pad);
  return writeWav(w.fmtChunk, [w.data.subarray(a * blockAlign, b * blockAlign)]);
}

/** A beat's spoken length shared among its chunks, by the letters each has. */
export function spread(chunks: string[], seconds: number): number[] {
  const sizes = chunks.map((c) => Math.max(1, c.replace(/[^\p{L}\p{N}]/gu, "").length));
  const all = sizes.reduce((n, x) => n + x, 0);
  return sizes.map((x) => (seconds * x) / all);
}

const sameFormat = (a: WavFormat, b: WavFormat) =>
  a.format === b.format &&
  a.channels === b.channels &&
  a.sampleRate === b.sampleRate &&
  a.bitsPerSample === b.bitsPerSample;

/** Joins each beat's chunk WAVs into one, with the gaps between; all must share one format. */
export function joinWavs(beats: Uint8Array[][], gaps: Gaps = GAPS): Uint8Array {
  const wavs = beats.map((b) => b.map(readWav));
  const first = wavs.flat()[0];
  if (!first) throw new Error("There's no narration to join.");
  if (!wavs.flat().every((w) => sameFormat(w.fmt, first.fmt)))
    throw new Error("The voice gave lines in different sound formats, so they can't be joined.");
  const { blockAlign, sampleRate } = first.fmt;
  // Unsigned 8-bit PCM is silent at 128, every other kind at 0.
  const quiet = first.fmt.bitsPerSample === 8 && first.fmt.format === 1 ? 0x80 : 0;
  const silence = (s: number) =>
    new Uint8Array(Math.round(s * sampleRate) * blockAlign).fill(quiet);
  const parts: Uint8Array[] = [];
  wavs.forEach((beat, i) => {
    if (i > 0) parts.push(silence(gaps.beat));
    beat.forEach((w, j) => {
      if (j > 0) parts.push(silence(gaps.chunk));
      parts.push(w.data);
    });
  });
  return writeWav(first.fmtChunk, parts);
}

export type Span = { start: number; end: number };
export type Timeline = {
  beats: (Span & { id: string; chunks: (Span & { text: string })[] })[];
  total: number;
};

/** How long a chunk takes to say when nothing voices it. */
export const estimateSeconds = (chunk: string) => words(chunk).length / WORDS_PER_SECOND;

/**
 * When each chunk and beat starts and ends, from each chunk's length in seconds
 * (`lengths[beat][chunk]`); with none given, lengths are estimated from words.
 */
export function timeline(beats: Beat[], lengths?: number[][], gaps: Gaps = GAPS): Timeline {
  let t = 0;
  const out: Timeline["beats"] = beats.map((b, i) => {
    if (i > 0) t += gaps.beat;
    const start = t;
    const chunks = b.chunks.map((c, j) => {
      if (j > 0) t += gaps.chunk;
      const s = t;
      t += lengths?.[i]?.[j] ?? estimateSeconds(c);
      return { text: c, start: s, end: t };
    });
    return { id: b.id, start, end: t, chunks };
  });
  return { beats: out, total: t };
}
