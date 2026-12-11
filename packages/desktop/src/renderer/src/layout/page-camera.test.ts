import { describe, expect, it } from "vitest";
import { camera, cameraPlace, provideCamera } from "./map-camera.ts";
import { headingInSight, sectionAtPath } from "./page-camera.ts";

describe("the camera on the page", () => {
  it("leaves a heading that is already in sight where it is", () => {
    expect(headingInSight(120, 30, 800)).toBe(true);
    // Above the view, or down where the voice bar sits: not in sight.
    expect(headingInSight(-10, 30, 800)).toBe(false);
    expect(headingInSight(700, 30, 800)).toBe(false);
    expect(headingInSight(900, 30, 800)).toBe(false);
  });

  it("finds an edit's section, or the nearest one above a section that isn't there yet", () => {
    const sections = [{ path: ["Plan"] }, { path: ["Plan", "Pricing"] }];
    expect(sectionAtPath(sections, ["Plan", "Pricing"])).toBe(sections[1]);
    expect(sectionAtPath(sections, ["Plan", "Pricing", "New tier"])).toBe(sections[1]);
    expect(sectionAtPath(sections, ["Plan", "Launch"])).toBe(sections[0]);
    expect(sectionAtPath(sections, ["Elsewhere"])).toBeNull();
  });

  it("answers for the page only while no map is up", () => {
    const asked: string[] = [];
    const of = (name: string) => ({
      focus: () => {
        asked.push(name);
      },
      resume: () => undefined,
    });
    expect(cameraPlace()).toBeNull();
    camera().focus(["a"]);
    provideCamera(of("page"), "page");
    expect(cameraPlace()).toBe("page");
    camera().focus(["a"]);
    provideCamera(of("map"));
    expect(cameraPlace()).toBe("map");
    camera().focus(["a"]);
    provideCamera(null);
    camera().focus(["a"]);
    provideCamera(null, "page");
    expect(asked).toEqual(["page", "map", "page"]);
  });
});
