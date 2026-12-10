import { describe, expect, it } from "vitest";
import { keepPlace, placeOf } from "./view-places.ts";

describe("view places", () => {
  it("keeps each tab's place, and gives a new tab the file's latest", () => {
    keepPlace("page", "t1|a.html", "a.html", { y: 100 });
    keepPlace("page", "t2|a.html", "a.html", { y: 400 });
    expect(placeOf("page", "t1|a.html", "a.html")).toEqual({ y: 100 });
    expect(placeOf("page", "t2|a.html", "a.html")).toEqual({ y: 400 });
    expect(placeOf("page", "t3|a.html", "a.html")).toEqual({ y: 400 });
    expect(placeOf("page", "t1|b.html", "b.html")).toBeUndefined();
  });

  it("keeps one kind of place apart from another on the same file", () => {
    keepPlace("drawing", "t1|d.excalidraw", "d.excalidraw", { zoom: 2 });
    keepPlace("scroll", "t1|d.excalidraw", "d.excalidraw", { top: 5 });
    expect(placeOf("drawing", "t1|d.excalidraw", "d.excalidraw")).toEqual({ zoom: 2 });
  });
});
