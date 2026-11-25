import { useEffect, useState } from "react";

/**
 * Whether the map shows its strip of keys (Tab, Enter, Double-click, ⌫, arrows)
 * (the doc's ⋯ menu, Show Shortcuts). On unless turned off; kept on this Mac, and every
 * open window follows a change.
 */
const KEY = "anur.mapKeys";
const CHANGED = "anur:map-keys";

export function loadMapKeys(storage: Pick<Storage, "getItem">): boolean {
  try {
    return storage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function saveMapKeys(storage: Pick<Storage, "setItem">, on: boolean) {
  try {
    storage.setItem(KEY, on ? "on" : "off");
  } catch {
    // Storage blocked: the choice holds until Anur restarts.
  }
  window.dispatchEvent(new CustomEvent(CHANGED));
}

/** Whether the keys strip shows now, following changes made here or in another window. */
export function useMapKeys(): boolean {
  const [on, setOn] = useState(() => loadMapKeys(window.localStorage));
  useEffect(() => {
    const read = () => {
      setOn(loadMapKeys(window.localStorage));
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
