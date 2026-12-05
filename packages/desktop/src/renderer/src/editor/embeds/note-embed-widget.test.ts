import { describe, expect, it } from "vitest";
import { embeddedLines } from "./note-embed-widget.ts";

const NOTE =
  "---\ntags: [a]\n---\n# Other\n\nIntro.\n\n## Part two\n\nText. ^blk1\n\n### Deeper\n\nMore.\n\n## Part three\n\nLast.\n";

describe("a note embed", () => {
  it("shows the note past its properties and title", () => {
    expect(embeddedLines(NOTE, null)?.[0]).toBe("Intro.");
  });
  it("shows one section with its subsections", () => {
    expect(embeddedLines(NOTE, "Part two")).toEqual(["Text. ^blk1", "", "### Deeper", "", "More."]);
  });
  it("shows the line a block id marks", () => {
    expect(embeddedLines(NOTE, "^blk1")).toEqual(["Text. ^blk1"]);
  });
  it("says so when the heading isn't there", () => {
    expect(embeddedLines(NOTE, "Nope")).toBeNull();
  });
});
