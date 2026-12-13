import { describe, expect, it } from "vitest";
import { type Camera, camera, cameraPlace, dropCamera, provideCamera } from "./map-camera.ts";

const made = (): Camera => ({ focus: () => undefined, resume: () => undefined });

describe("the open doc's camera", () => {
  it("is the map's while it's up, else the page's", () => {
    const page = made();
    const map = made();
    provideCamera(page, "page");
    provideCamera(map, "map");
    expect(camera()).toBe(map);
    dropCamera(map, "map");
    expect(cameraPlace()).toBe("page");
    dropCamera(page, "page");
    expect(cameraPlace()).toBe(null);
  });

  it("isn't dropped by a page going behind after another came to the front (doc-alive.ts)", () => {
    const behind = made();
    const front = made();
    provideCamera(behind, "page");
    provideCamera(front, "page");
    dropCamera(behind, "page");
    expect(camera()).toBe(front);
    dropCamera(front, "page");
  });
});
