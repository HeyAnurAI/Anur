import { useEffect, useState } from "react";

/**
 * The maps' background (Settings → Appearance): dots that move with the map,
 * or plain paper. Kept on this Mac; every open window follows a change.
 */
export type MapBackground = "dots" | "none";

const KEY = "anur.mapBackground";
const CHANGED = "anur:map-background";

export function loadMapBackground(storage: Pick<Storage, "getItem">): MapBackground {
  try {
    return storage.getItem(KEY) === "none" ? "none" : "dots";
  } catch {
    return "dots";
  }
}

export function saveMapBackground(storage: Pick<Storage, "setItem">, bg: MapBackground) {
  try {
    storage.setItem(KEY, bg);
  } catch {
    // Storage blocked: the choice holds until Anur restarts.
  }
  window.dispatchEvent(new CustomEvent(CHANGED));
}

/** The maps' background now, following changes made here or in another window. */
export function useMapBackground(): MapBackground {
  const [bg, setBg] = useState<MapBackground>(() => loadMapBackground(window.localStorage));
  useEffect(() => {
    const read = () => {
      setBg(loadMapBackground(window.localStorage));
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
  return bg;
}
