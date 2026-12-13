/**
 * The open doc's camera, for anything that wants a box shown: voice mode, a list,
 * a search or an agent. The map says how (`provideCamera`), and so does the page,
 * where a box is its section; callers only ask. While the map is up it is the
 * map's that answers. With neither open, asking does nothing.
 */
/**
 * How a box the camera has come to is marked for a moment: plainly, or in green as something
 * just kept (the brand's green is "applied, kept").
 */
export type CameraTone = "shown" | "kept";
/** How long the mark stays, fading. */
export const SHOWN_MS = 1500;

export type Camera = {
  /**
   * Show these boxes, moving only if they aren't already in sight and readable; `go` moves
   * regardless. Moved to or not, they are marked for a moment (`tone`), so the eye finds them.
   */
  focus: (boxes: readonly string[], go?: boolean, tone?: CameraTone) => void;
  /** A new thing was asked for: following starts again, though the person moved the map by hand. */
  resume: () => void;
};

export type CameraPlace = "map" | "page";

const cameras: Record<CameraPlace, Camera | null> = { map: null, page: null };
const NONE: Camera = { focus: () => undefined, resume: () => undefined };

export function provideCamera(camera: Camera | null, where: CameraPlace = "map"): void {
  cameras[where] = camera;
}

/** This camera stops answering, unless another has taken its place, as a kept page's in front (doc-alive.ts). */
export function dropCamera(camera: Camera, where: CameraPlace = "map"): void {
  if (cameras[where] === camera) cameras[where] = null;
}

/** Whose camera answers now: the map's while it is up, else the page's. */
export const cameraPlace = (): CameraPlace | null =>
  cameras.map ? "map" : cameras.page ? "page" : null;

export const camera = (): Camera => cameras.map ?? cameras.page ?? NONE;
