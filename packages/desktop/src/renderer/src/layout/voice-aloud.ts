/**
 * A reply read out when its speaker is pressed: a sentence at a time in the voice
 * picked in Settings → Voice, one reply at a time. Apart from voice mode, which
 * says its own replies; it stops when voice mode starts, so the microphone never
 * hears it as the person.
 */
import { useSyncExternalStore } from "react";
import { anur } from "../bridge.ts";
import { loadVoice } from "../regions/voice-pref.ts";
import { sentencesIn, spokenText } from "./voice-session.ts";

/** Which reply is being read, by the key its button gave; null when none is. */
let now: string | null = null;
let run = 0;
let ctx: AudioContext | null = null;
let node: AudioBufferSourceNode | null = null;
const told = new Set<() => void>();

const setNow = (key: string | null) => {
  if (key === now) return;
  now = key;
  for (const tell of told) tell();
};

export function stopAloud(): void {
  run += 1;
  try {
    node?.stop();
  } catch {
    // Already ended.
  }
  node = null;
  setNow(null);
}

/** Read this reply out; pressed again on the one being read, it stops. */
export async function readAloud(key: string, text: string): Promise<void> {
  const same = now === key;
  stopAloud();
  if (same) return;
  const mine = run;
  setNow(key);
  ctx ??= new AudioContext();
  const out = ctx;
  const cut = sentencesIn(`${spokenText(text)} `);
  const lines = [...cut.whole, ...(cut.rest.trim() ? [cut.rest.trim()] : [])];
  const sound = (line: string | undefined) =>
    line
      ? anur
          .call("voice:speak", { text: line.slice(0, 600), voice: loadVoice() })
          .then(({ wav }) =>
            wav
              ? out.decodeAudioData(Uint8Array.from(atob(wav), (c) => c.charCodeAt(0)).buffer)
              : null,
          )
          .catch(() => null)
      : null;
  let next = sound(lines[0]);
  for (let i = 0; i < lines.length; i++) {
    const buffer = await next;
    if (mine !== run) return;
    // The next sentence's sound is made while this one is said, so there is no gap between them.
    next = sound(lines[i + 1]);
    if (!buffer) continue;
    await new Promise<void>((resolve) => {
      const n = out.createBufferSource();
      n.buffer = buffer;
      n.connect(out.destination);
      n.onended = () => {
        resolve();
      };
      node = n;
      n.start();
    });
    if (mine !== run) return;
  }
  node = null;
  setNow(null);
}

function subscribe(tell: () => void): () => void {
  if (!told.size) window.addEventListener("anur:voice-on", stopAloud);
  told.add(tell);
  return () => {
    told.delete(tell);
    if (!told.size) window.removeEventListener("anur:voice-on", stopAloud);
  };
}

/** Whether the reply with this key is the one being read. */
export const useReadingAloud = (key: string): boolean =>
  useSyncExternalStore(subscribe, () => now === key);
