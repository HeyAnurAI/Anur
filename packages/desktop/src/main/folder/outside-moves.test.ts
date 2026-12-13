import { describe, expect, it } from "vitest";
import { movedScope, pairMoves } from "./outside-moves.ts";

const none = () => null;

describe("docs moved outside Anur", () => {
  it("pairs a doc moved into a new folder by its name, as an agent's mv does", () => {
    expect(
      pairMoves(
        ["product/Strategy.md", "product/Notes.md"],
        ["product/b2b/Strategy.md"],
        none,
        none,
      ),
    ).toEqual([{ from: "product/Strategy.md", to: "product/b2b/Strategy.md" }]);
  });

  it("pairs a renamed doc by the text Anur last knew of it", () => {
    const last: Record<string, string> = { "Plan.md": "# Plan\n\nShip it.\n" };
    const now: Record<string, string> = { "Launch plan.md": "# Plan\n\nShip it.\n" };
    expect(
      pairMoves(
        ["Plan.md"],
        ["Launch plan.md"],
        (r) => last[r] ?? null,
        (r) => now[r] ?? null,
      ),
    ).toEqual([{ from: "Plan.md", to: "Launch plan.md" }]);
  });

  it("follows a moved folder, docs of the same name in it included", () => {
    expect(
      pairMoves(
        ["docs/Guide.md", "docs/README.md", "docs/api/README.md"],
        ["archive/docs/Guide.md", "archive/docs/README.md", "archive/docs/api/README.md"],
        none,
        none,
      ),
    ).toEqual([
      { from: "docs/Guide.md", to: "archive/docs/Guide.md" },
      { from: "docs/README.md", to: "archive/docs/README.md" },
      { from: "docs/api/README.md", to: "archive/docs/api/README.md" },
    ]);
  });

  it("guesses nothing when two docs could each be the one", () => {
    expect(pairMoves(["a/Notes.md", "b/Notes.md"], ["c/Notes.md"], none, none)).toEqual([]);
    expect(pairMoves(["a/Notes.md"], ["b/Notes.md", "c/Notes.md"], none, none)).toEqual([]);
    const same = () => "# Empty\n";
    expect(pairMoves(["One.md", "Two.md"], ["Three.md"], same, same)).toEqual([]);
  });

  it("leaves a doc deleted and another made, with different names and text, apart", () => {
    expect(
      pairMoves(
        ["Old.md"],
        ["New.md"],
        () => "# Old\n",
        () => "# New\n",
      ),
    ).toEqual([]);
  });
});

describe("a decision kept on a doc that moved", () => {
  const moves = [{ from: "product/Strategy.md", to: "product/b2b/Strategy.md" }];

  it("is kept on the doc at its new path, on the whole doc or one section", () => {
    expect(movedScope("section:product/Strategy.md#", "", moves)).toBe(
      "section:product/b2b/Strategy.md#",
    );
    expect(movedScope("section:product/Strategy.md#Strategy › Plans", "", moves)).toBe(
      "section:product/b2b/Strategy.md#Strategy › Plans",
    );
  });

  it("reads a repo's paths from that repo", () => {
    const inRepo = [{ from: "api/docs/Guide.md", to: "api/Guide.md" }];
    expect(movedScope("section:docs/Guide.md#", "api", inRepo)).toBe("section:Guide.md#");
    expect(
      movedScope("section:docs/Guide.md#", "api", [
        { from: "api/docs/Guide.md", to: "web/Guide.md" },
      ]),
    ).toBe(null);
  });

  it("leaves others as they are", () => {
    expect(movedScope("repo", "", moves)).toBe(null);
    expect(movedScope("everywhere", "~", moves)).toBe(null);
    expect(movedScope("section:product/Other.md#", "", moves)).toBe(null);
  });
});
