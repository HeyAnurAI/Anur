import { voiceNamed } from "../../../shared/voices.ts";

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
