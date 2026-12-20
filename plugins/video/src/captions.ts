/** WebVTT captions from a video's timeline: one cue per chunk of narration. */
import type { Timeline } from "./narration.ts";

/** A WebVTT timestamp, hours always written: 00:01:05.250. */
export function stamp(seconds: number): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(
    Math.floor(ms / 1000) % 60,
  )}.${pad(ms % 1000, 3)}`;
}

const escape = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replace(/\s+/g, " ");

export function captions(t: Timeline): string {
  const cues = t.beats.flatMap((b) =>
    b.chunks.map((c) => `${stamp(c.start)} --> ${stamp(c.end)}\n${escape(c.text.trim())}`),
  );
  return `WEBVTT\n\n${cues.join("\n\n")}\n`;
}

/** The end of a captions file's last cue in seconds, or null when it has none. */
export function captionsLength(vtt: string): number | null {
  const ends = [...vtt.matchAll(/--> (?:(\d+):)?(\d{2}):(\d{2})\.(\d{3})/g)];
  const m = ends.at(-1);
  if (!m) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
}
