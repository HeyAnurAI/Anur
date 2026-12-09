/**
 * The open map's camera, for anything that wants a box shown: voice mode now, a
 * list, a search or an agent later. The map says how (`provideCamera`); callers
 * only ask. With no map open, asking does nothing.
 */
export type Camera = {
  /** Show these boxes, moving only if they aren't already in sight and readable; `go` moves regardless. */
  focus: (boxes: readonly string[], go?: boolean) => void;
  /** A new thing was asked for: following starts again, though the person moved the map by hand. */
  resume: () => void;
};

let now: Camera | null = null;

export function provideCamera(camera: Camera | null): void {
  now = camera;
}

export const camera = (): Camera => now ?? { focus: () => undefined, resume: () => undefined };
