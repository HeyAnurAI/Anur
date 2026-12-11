/**
 * Whether voice mode can be used now, for everything that offers it: the map's
 * button, the message box's and a reply's speaker (docs/patterns.md, Voice).
 * Asked of the main process once for all of them, and again while its files
 * are still coming.
 */
import { useSyncExternalStore } from "react";
import { anur } from "../bridge.ts";
import type { ChatAgent } from "./voice-picks.ts";

/**
 * ready: switched on and all of it here. getting: switched on, its files still coming.
 * off: not switched on (Settings → Voice). absent: nowhere to hear or speak from.
 */
export type VoiceReady = "ready" | "getting" | "off" | "absent";

export type VoiceOffer = {
  ready: VoiceReady;
  /** A voice bar is on screen: there is something for the message box's button to start. */
  here: boolean;
  /** Voice mode is on now. */
  on: boolean;
};

type Status = { hear: string; speak: string; turn: string; on: boolean } | null;

/**
 * All of it or none: ready once both models that hear and the voice are here, so the first
 * thing said is heard as well as the hundredth.
 */
export function readyOf(s: Status): VoiceReady {
  if (!s) return "absent";
  if (s.hear === "ready" && s.speak === "ready" && s.turn === "ready") return "ready";
  return s.on ? "getting" : "off";
}

let state: VoiceOffer = { ready: "absent", here: false, on: false };
const told = new Set<() => void>();
let bars = 0;
let asked = 0;
let again: ReturnType<typeof setTimeout> | null = null;

const set = (next: Partial<VoiceOffer>) => {
  if ((Object.keys(next) as (keyof VoiceOffer)[]).every((k) => state[k] === next[k])) return;
  state = { ...state, ...next };
  for (const tell of told) tell();
};

async function ask(): Promise<void> {
  if (again) clearTimeout(again);
  again = null;
  const mine = (asked += 1);
  const s = await Promise.resolve()
    .then(() => anur.call("voice:status", {}))
    .catch(() => null);
  if (mine !== asked) return;
  const ready = readyOf(s);
  set({ ready });
  // Switched on and still coming: asked again. Off, Settings says when that changes.
  if (ready === "getting" && told.size) again = setTimeout(() => void ask(), 3000);
}

const onChanged = () => void ask();
const onOn = () => {
  set({ on: true });
};
const onOff = () => {
  set({ on: false });
};

function subscribe(tell: () => void): () => void {
  if (!told.size) {
    window.addEventListener("anur:voice-changed", onChanged);
    window.addEventListener("anur:voice-on", onOn);
    window.addEventListener("anur:voice-off", onOff);
    void ask();
  }
  told.add(tell);
  return () => {
    told.delete(tell);
    if (told.size) return;
    window.removeEventListener("anur:voice-changed", onChanged);
    window.removeEventListener("anur:voice-on", onOn);
    window.removeEventListener("anur:voice-off", onOff);
    if (again) clearTimeout(again);
    again = null;
  };
}

export const useVoiceOffer = (): VoiceOffer => useSyncExternalStore(subscribe, () => state);

/** A voice bar is on screen, until the return is called. */
export function voiceBarHere(): () => void {
  bars += 1;
  set({ here: true });
  return () => {
    bars -= 1;
    set({ here: bars > 0 });
  };
}

/**
 * What a message box in the side panel shows, for voice mode started from it: the chat it
 * replies in (none for a box that starts a chat), and who answers there. The session goes on
 * in that chat, on voice's own agent; who answered there before is kept for the bar's naming.
 */
export type VoiceChat = { thread: string | null } & ChatAgent;

/**
 * Start voice mode on the bar that is on screen, or end it. `chat` is the message box it was
 * asked from: the session goes on in that box's chat, or makes one. None is the map's own button.
 */
export const toggleVoice = (chat: VoiceChat | null = null) => {
  window.dispatchEvent(new CustomEvent("anur:voice-toggle", { detail: chat }));
};

/** Settings → Voice, where voice mode is switched on and its files are fetched. */
export const openVoiceSettings = () => {
  window.dispatchEvent(new CustomEvent("anur:open-settings", { detail: { section: "voice" } }));
};

/** The microphone couldn't be opened: said where the app says such things. */
export const cantHear = () => {
  window.dispatchEvent(
    new CustomEvent("anur:cant-hear", {
      detail: "Anur can't hear: allow the microphone for it in System Settings.",
    }),
  );
};
