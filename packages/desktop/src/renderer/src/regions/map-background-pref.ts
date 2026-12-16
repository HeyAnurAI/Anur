import { isHexColor, type HexColor } from "@anur/core";
import { useEffect, useState } from "react";

/**
 * The maps' background (Style → Canvas): a pattern that moves with the map, dots,
 * a grid or ruled lines, or plain paper. Kept on this Mac; every open window follows a change.
 */
export const MAP_PATTERNS = ["dots", "grid", "lines"] as const;
export type MapBackground = (typeof MAP_PATTERNS)[number] | "none";

const KEY = "anur.mapBackground";
const CHANGED = "anur:map-background";

export function loadMapBackground(storage: Pick<Storage, "getItem">): MapBackground {
  try {
    const v = storage.getItem(KEY);
    return v === "none" ? "none" : (MAP_PATTERNS.find((p) => p === v) ?? "dots");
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

/** The map's canvas color (36.3), as Excalidraw's canvas backgrounds; paper is Anur's own. White unless picked (Harshit, 2026-12-15). */
export const MAP_CANVASES = ["paper", "white", "gray", "blue", "yellow"] as const;
/** One of Excalidraw's, or a color of the person's own. */
export type MapCanvas = (typeof MAP_CANVASES)[number] | HexColor;
const CANVAS_KEY = "anur.mapCanvas";

export function loadMapCanvas(storage: Pick<Storage, "getItem">): MapCanvas {
  try {
    const v = storage.getItem(CANVAS_KEY);
    return MAP_CANVASES.find((c) => c === v) ?? (isHexColor(v) ? v : "white");
  } catch {
    return "white";
  }
}

export function saveMapCanvas(storage: Pick<Storage, "setItem">, canvas: MapCanvas) {
  try {
    storage.setItem(CANVAS_KEY, canvas);
  } catch {
    // Storage blocked: the choice holds until Anur restarts.
  }
  window.dispatchEvent(new CustomEvent(CHANGED));
}

/** The map's canvas color now, following changes made here or in another window. */
export function useMapCanvas(): MapCanvas {
  const [c, setC] = useState<MapCanvas>(() => loadMapCanvas(window.localStorage));
  useEffect(() => {
    const read = () => {
      setC(loadMapCanvas(window.localStorage));
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === CANVAS_KEY) read();
    };
    window.addEventListener(CHANGED, read);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(CHANGED, read);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return c;
}

/** A canvas color of the person's own as it is drawn: as picked in light mode, a tint of it on the dark canvas in dark. */
export const canvasColor = (c: HexColor) =>
  `light-dark(${c}, color-mix(in oklab, ${c} 18%, #121212))`;

/** Dots and canvas color on the page's root, where both maps' CSS reads them: Mac and web. */
export function useMapLook() {
  const bg = useMapBackground();
  const canvas = useMapCanvas();
  useEffect(() => {
    document.documentElement.dataset.mapBackground = bg;
    document.documentElement.dataset.mapCanvas = isHexColor(canvas) ? "custom" : canvas;
    // A color of the person's own, as picked in light mode; in dark, a tint of it on the dark canvas.
    if (isHexColor(canvas))
      document.documentElement.style.setProperty("--canvas", canvasColor(canvas));
    else document.documentElement.style.removeProperty("--canvas");
  }, [bg, canvas]);
}
