import { VOICE_STYLE, VOICE_STYLE_MAX } from "../../../shared/voice-ask.ts";
import { phononVoice as voiceNamed } from "@heyanurai/voice";

/** The voice Anur speaks in, picked in Settings → Voice and kept on this Mac. */
const KEY = "anur.voice";

export function loadVoice(storage: Pick<Storage, "getItem"> = window.localStorage): string {
  try {
    return voiceNamed(storage.getItem(KEY));
  } catch {
    return voiceNamed(null);
  }
}

export function saveVoice(name: string, storage: Pick<Storage, "setItem"> = window.localStorage) {
  try {
    storage.setItem(KEY, voiceNamed(name));
  } catch {
    // Storage blocked: the voice holds until Anur restarts.
  }
}

/** How spoken answers sound, written in Settings → Voice and kept on this computer or browser. */
const STYLE_KEY = "anur.voiceStyle";

/** The person's own How it answers; "" when they kept the default or emptied the box. */
export function loadVoiceStyle(storage: Pick<Storage, "getItem"> = window.localStorage): string {
  try {
    const mine = (storage.getItem(STYLE_KEY) ?? "").trim();
    return mine === VOICE_STYLE ? "" : mine.slice(0, VOICE_STYLE_MAX);
  } catch {
    return "";
  }
}

export function saveVoiceStyle(
  text: string,
  storage: Pick<Storage, "setItem" | "removeItem"> = window.localStorage,
) {
  try {
    const mine = text.trim();
    if (!mine || mine === VOICE_STYLE) storage.removeItem(STYLE_KEY);
    else storage.setItem(STYLE_KEY, mine.slice(0, VOICE_STYLE_MAX));
  } catch {
    // Storage blocked: the default holds.
  }
}
