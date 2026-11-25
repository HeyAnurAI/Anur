import { useEffect, useState } from "react";

/**
 * Whether the map's right-hand panel shows the Style tab beside Claude
 * (Settings → Appearance). On unless turned off; kept on this Mac, and every
 * open window follows a change.
 */
const KEY = "anur.styleTab";
const CHANGED = "anur:style-tab";

export function loadStyleTab(storage: Pick<Storage, "getItem">): boolean {
  try {
    return storage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function saveStyleTab(storage: Pick<Storage, "setItem">, on: boolean) {
  try {
    storage.setItem(KEY, on ? "on" : "off");
  } catch {
    // Storage blocked: the choice holds until Anur restarts.
  }
  window.dispatchEvent(new CustomEvent(CHANGED));
}

/** Whether the Style tab shows now, following changes made here or in another window. */
export function useStyleTab(): boolean {
  const [on, setOn] = useState(() => loadStyleTab(window.localStorage));
  useEffect(() => {
    const read = () => {
      setOn(loadStyleTab(window.localStorage));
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
