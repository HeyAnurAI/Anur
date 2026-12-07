import { useEffect, useState } from "react";

/**
 * Whether dev mode is on (Settings → General): the chat panel then shows a button that
 * copies the chat's session info for debugging. Off unless turned on; kept on this Mac, and every
 * open window follows a change.
 */
const KEY = "anur.devMode";
const CHANGED = "anur:dev-mode";

export function loadDevMode(storage: Pick<Storage, "getItem">): boolean {
  try {
    return storage.getItem(KEY) === "on";
  } catch {
    return false;
  }
}

export function saveDevMode(storage: Pick<Storage, "setItem">, on: boolean) {
  try {
    storage.setItem(KEY, on ? "on" : "off");
  } catch {
    // Storage blocked: the choice holds until Anur restarts.
  }
  window.dispatchEvent(new CustomEvent(CHANGED));
}

/** Whether dev mode is on now, following changes made here or in another window. */
export function useDevMode(): boolean {
  const [on, setOn] = useState(() => loadDevMode(window.localStorage));
  useEffect(() => {
    const read = () => {
      setOn(loadDevMode(window.localStorage));
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY) read();
    };
    window.addEventListener(CHANGED, read);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(CHANGED, read);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return on;
}
