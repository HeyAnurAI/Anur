import { describe, expect, it } from "vitest";
import { aboutParts, openPart } from "./about-line.ts";

describe("the grey line under a box's name", () => {
  it("names only what the box has, in order, counted in its own words", () => {
    expect(
      aboutParts({ decisions: 3, sources: 1, history: 6, links: 2 }).map((p) => p.label),
    ).toEqual(["3 decisions", "1 source", "History", "2 links here"]);
    expect(
      aboutParts({ decisions: 1, sources: 0, history: 0, links: 1 }).map((p) => p.label),
    ).toEqual(["1 decision", "1 link here"]);
  });

  it("is empty for a box with nothing but chats, so no line shows", () => {
    expect(aboutParts({ decisions: 0, sources: 0, history: 0, links: 0 })).toEqual([]);
  });

  it("opens the part kept open only on a box that has it", () => {
    const parts = aboutParts({ decisions: 2, sources: 0, history: 4, links: 0 });
    expect(openPart(parts, "decisions")).toBe("decisions");
    expect(openPart(parts, "sources")).toBeNull();
    expect(openPart(parts, "")).toBeNull();
  });
});
