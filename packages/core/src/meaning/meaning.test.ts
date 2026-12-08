import { describe, expect, it } from "vitest";
import {
  MEANING_MIN,
  PIECE_CHARS,
  meaningPieces,
  nearestSections,
  pieceInput,
  sectionKey,
  type MeaningHit,
} from "./meaning.ts";

const DOC = [
  "# Plan",
  "",
  "Intro line.",
  "",
  "## Education",
  "",
  "I did my BS at UCLA.",
  "",
  "Then two years at a startup.",
  "",
  "## Empty",
  "",
].join("\n");

describe("meaning pieces", () => {
  it("packs a section's paragraphs into one piece, with its heading path and first line", () => {
    const edu = meaningPieces(DOC, "Plan.md").filter((p) => p.path.at(-1) === "Education");
    expect(edu).toHaveLength(1);
    expect(edu[0]?.line).toBe(5);
    expect(edu[0]?.text).toContain("BS at UCLA");
    expect(edu[0]?.text).toContain("startup");
    expect(pieceInput(edu[0] ?? { path: [], text: "" })).toMatch(/^Plan > Education\n/);
  });

  it("cuts a paragraph longer than a piece, and never makes an empty one", () => {
    const long = `# T\n\n${"word ".repeat(PIECE_CHARS)}`;
    const pieces = meaningPieces(long, "T.md");
    expect(pieces.length).toBeGreaterThan(3);
    expect(pieces.every((p) => p.text.length > 0 && p.text.length <= PIECE_CHARS)).toBe(true);
  });

  it("starts a new piece when the next paragraph won't fit", () => {
    const para = "x".repeat(PIECE_CHARS * 0.6);
    const pieces = meaningPieces(`# T\n\n${para}\n\n${para}`, "T.md");
    expect(pieces.map((p) => p.line)).toEqual([1, 5]);
  });
});

const hit = (doc: string, h: string, score: number): MeaningHit => ({
  doc,
  path: ["Plan", h],
  line: 1,
  text: h,
  score,
});

describe("nearest sections", () => {
  it("keeps a section's best piece, best first", () => {
    const got = nearestSections([
      hit("a.md", "A", 0.7),
      hit("a.md", "A", 0.8),
      hit("a.md", "B", 0.75),
    ]);
    expect(got.map((h) => [h.path[1], h.score])).toEqual([
      ["A", 0.8],
      ["B", 0.75],
    ]);
  });

  it("leaves out weak hits rather than guess", () => {
    expect(nearestSections([hit("a.md", "A", MEANING_MIN - 0.01)])).toEqual([]);
  });

  it("leaves out sections the words found already", () => {
    const skip = new Set([sectionKey("a.md", ["Plan", "A"])]);
    expect(
      nearestSections([hit("a.md", "A", 0.9), hit("b.md", "A", 0.8)], skip).map((h) => h.doc),
    ).toEqual(["b.md"]);
  });
});
