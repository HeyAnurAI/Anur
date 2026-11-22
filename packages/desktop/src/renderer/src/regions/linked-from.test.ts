import { describe, expect, it } from "vitest";
import { linkedFromLabel } from "./linked-from.ts";

describe("who links here", () => {
  it("says map on the map and page on the page", () => {
    expect(linkedFromLabel([{ doc: "A.md" }], "map")).toBe("1 map links here");
    expect(linkedFromLabel([{ doc: "A.md" }], "page")).toBe("1 page links here");
    expect(linkedFromLabel([{ doc: "A.md" }, { doc: "B.md" }], "map")).toBe("2 maps link here");
  });

  it("counts a doc linking twice once", () => {
    expect(linkedFromLabel([{ doc: "A.md" }, { doc: "A.md" }], "page")).toBe("1 page links here");
  });
});
