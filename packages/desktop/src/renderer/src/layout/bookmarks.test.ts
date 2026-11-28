import { describe, expect, it } from "vitest";
import {
  type Bookmark,
  bookmarkName,
  boxIndex,
  flatBookmarks,
  movedBookmark,
  movedDocs,
  parseBookmarks,
  refreshed,
  renamedGroup,
  toggled,
  ungrouped,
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
    const [box] = flatBookmarks(refreshed([pricing], "Plan.md", now, ["s1", "s2"]));
    expect(box?.box?.path).toEqual(["Plan", "Price"]);
    expect(
      flatBookmarks(movedDocs([pricing], [{ from: "Plan.md", to: "GTM/Plan.md" }]))[0]?.path,
    ).toBe("GTM/Plan.md");
  });

  it("leaves out what it can't read", () => {
    expect(parseBookmarks("not json")).toEqual([]);
    expect(parseBookmarks('[{"path":1},{"path":"A.md"},{"path":"B.md","box":null}]')).toEqual([
      { path: "B.md", box: null },
    ]);
  });

  it("names a box with its doc", () => {
    expect(bookmarkName(pricing)).toBe("Plan › Pricing");
    expect(bookmarkName({ path: "GTM/Miro.md", box: null })).toBe("Miro");
  });
});

describe("bookmark groups", () => {
  const notes: Bookmark = { path: "Notes.md", box: null };
  const ideas = { group: "g1", name: "Ideas", items: [] as Bookmark[] };

  it("reads groups as stored, and old lists without them", () => {
    const raw = JSON.stringify([doc, { ...ideas, items: [notes, { path: 3 }] }]);
    expect(parseBookmarks(raw)).toEqual([doc, { ...ideas, items: [notes] }]);
    expect(flatBookmarks(parseBookmarks(raw))).toEqual([doc, notes]);
  });

  it("moves a bookmark into a group and back out before another", () => {
    const inGroup = movedBookmark([doc, notes, ideas], notes, { into: "g1" });
    expect(inGroup).toEqual([doc, { ...ideas, items: [notes] }]);
    expect(movedBookmark(inGroup, notes, { before: doc })).toEqual([notes, doc, ideas]);
    expect(movedBookmark(inGroup, notes, { end: true })).toEqual([doc, ideas, notes]);
  });

  it("drops beside a bookmark inside a group", () => {
    const list = [notes, { ...ideas, items: [doc] }];
    expect(movedBookmark(list, notes, { before: doc })).toEqual([
      { ...ideas, items: [notes, doc] },
    ]);
  });

  it("takes a bookmark out of a group on a second toggle, and keeps a deleted group's bookmarks", () => {
    const list = [{ ...ideas, items: [notes] }];
    expect(toggled(list, notes)).toEqual([{ ...ideas, items: [] }]);
    expect(ungrouped([doc, ...list], "g1")).toEqual([doc, notes]);
  });

  it("renames a group and follows a doc's move inside it", () => {
    const list = renamedGroup([{ ...ideas, items: [notes] }], "g1", "Later");
    expect(list).toEqual([{ ...ideas, name: "Later", items: [notes] }]);
    expect(flatBookmarks(movedDocs(list, [{ from: "Notes.md", to: "A/Notes.md" }]))[0]?.path).toBe(
      "A/Notes.md",
    );
  });
});
