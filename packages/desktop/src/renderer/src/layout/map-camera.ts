/**
 * The open doc's camera, for anything that wants a box shown: voice mode, a list,
 * a search or an agent. The map says how (`provideCamera`), and so does the page,
 * where a box is its section; callers only ask. While the map is up it is the
 * map's that answers. With neither open, asking does nothing.
 */
export type Camera = {
  /** Show these boxes, moving only if they aren't already in sight and readable; `go` moves regardless. */
  focus: (boxes: readonly string[], go?: boolean) => void;
  /** A new thing was asked for: following starts again, though the person moved the map by hand. */
  resume: () => void;
};

export type CameraPlace = "map" | "page";

const cameras: Record<CameraPlace, Camera | null> = { map: null, page: null };
const NONE: Camera = { focus: () => undefined, resume: () => undefined };

export function provideCamera(camera: Camera | null, where: CameraPlace = "map"): void {
  cameras[where] = camera;
}

/** Whose camera answers now: the map's while it is up, else the page's. */
export const cameraPlace = (): CameraPlace | null =>
  cameras.map ? "map" : cameras.page ? "page" : null;

export const camera = (): Camera => cameras.map ?? cameras.page ?? NONE;
