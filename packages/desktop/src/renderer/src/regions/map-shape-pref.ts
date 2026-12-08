import { useEffect, useState } from "react";

/**
 * What the map's boxes are drawn as. Pills, each a filled shape in its branch's
 * color, as Miro's mind map draws them: the default (Harshit, 2026-12-08, on the
 * team's own map: "I like it"). Or lines, text on a line, as it was until then.
 * Kept on this Mac; every open window follows a change.
 */
export type MapShape = "lines" | "pills";

const KEY = "anur.mapShape";
const CHANGED = "anur:map-shape";

export function loadMapShape(storage: Pick<Storage, "getItem">): MapShape {
  try {
    return storage.getItem(KEY) === "lines" ? "lines" : "pills";
  } catch {
    return "pills";
  }
}

export function saveMapShape(storage: Pick<Storage, "setItem">, shape: MapShape) {
  try {
    storage.setItem(KEY, shape);
  } catch {
    // Storage blocked: the shape holds until Anur restarts.
  }
  window.dispatchEvent(new CustomEvent(CHANGED));
}

/** The map's shape now, following changes made here or in another window. */
export function useMapShape(): MapShape {
  const [shape, setShape] = useState<MapShape>(() => loadMapShape(window.localStorage));
  useEffect(() => {
    const read = () => {
      setShape(loadMapShape(window.localStorage));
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
  return shape;
}
