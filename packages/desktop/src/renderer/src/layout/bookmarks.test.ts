import { describe, expect, it } from "vitest";
import {
  type Bookmark,
  bookmarkName,
  boxIndex,
  movedDocs,
  parseBookmarks,
  refreshed,
  toggled,
} from "./bookmarks.ts";

const pricing: Bookmark = { path: "Plan.md", box: { id: "s2", path: ["Plan", "Pricing"] } };
const doc: Bookmark = { path: "Plan.md", box: null };

describe("bookmarks", () => {
  it("adds a doc and a box in it apart, and takes one out on a second toggle", () => {
    const both = toggled(toggled([], doc), pricing);
    expect(both).toEqual([doc, pricing]);
    expect(toggled(both, pricing)).toEqual([doc]);
  });

  it("knows a renamed box by its ID, so the same box isn't added twice", () => {
    const renamed: Bookmark = { path: "Plan.md", box: { id: "s2", path: ["Plan", "Price"] } };
    expect(toggled([pricing], renamed)).toEqual([]);
  });

  it("keeps two boxes of the same name apart by their IDs", () => {
    const twin: Bookmark = { path: "Plan.md", box: { id: "s7", path: ["Plan", "Pricing"] } };
    expect(toggled([pricing], twin)).toEqual([pricing, twin]);
  });

  it("finds a box by ID, then by path, and says when it's gone", () => {
    const now = [{ path: ["Plan"] }, { path: ["Plan", "Price"] }];
    const box = { id: "s2", path: ["Plan", "Pricing"] };
    expect(boxIndex(box, now, ["s1", "s2"])).toBe(1);
    expect(boxIndex({ id: null, path: ["Plan", "Price"] }, now, [])).toBe(1);
    expect(boxIndex(box, now, ["s1", "s9"])).toBe(-1);
  });

  it("follows a box's rename and a doc's move", () => {
    const now = [{ path: ["Plan"] }, { path: ["Plan", "Price"] }];
    const [box] = refreshed([pricing], "Plan.md", now, ["s1", "s2"]);
    expect(box?.box?.path).toEqual(["Plan", "Price"]);
    expect(movedDocs([pricing], [{ from: "Plan.md", to: "GTM/Plan.md" }])[0]?.path).toBe(
      "GTM/Plan.md",
    );
  });

  it("leaves out what it can't read", () => {
    expect(parseBookmarks("not json")).toEqual([]);
    expect(parseBookmarks('[{"path":1},{"path":"A.md"},{"path":"B.md","box":null}]')).toEqual([
      { path: "B.md", box: null },
    ]);
  });

  it("keeps the bookmarks of a group saved before 2026-12-02, in its place", () => {
    const saved = JSON.stringify([
      { path: "A.md", box: null },
      { group: "g1", name: "Prep", items: [{ path: "B.md", box: null }, { path: 2 }] },
      { path: "C.md", box: null },
    ]);
    expect(parseBookmarks(saved).map((b) => b.path)).toEqual(["A.md", "B.md", "C.md"]);
  });

  it("names a box with its doc", () => {
    expect(bookmarkName(pricing)).toBe("Plan › Pricing");
    expect(bookmarkName({ path: "GTM/Miro.md", box: null })).toBe("Miro");
  });
});
