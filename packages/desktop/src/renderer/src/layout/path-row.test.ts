import { describe, expect, it } from "vitest";
import { crumbs, folderMenu, wikiLinkTo } from "./path-row.ts";

const DOCS = [
  "Ideas/Agent/Debate.md",
  "Ideas/Agent/Notes.md",
  "Ideas/Other.md",
  "Ideas/Deep/A/x.md",
  "Top.md",
];

describe("the path row", () => {
  it("splits a doc's path into segments, each listing its folder", () => {
    expect(crumbs("Ideas/Agent/Debate.md")).toEqual([
      { label: "Ideas", lists: "Ideas" },
      { label: "Agent", lists: "Ideas/Agent" },
      { label: "Debate", lists: "Ideas/Agent" },
    ]);
  });

  it("lists a folder's direct contents, folders as submenus first", () => {
    expect(folderMenu(DOCS, "Ideas", "Ideas/Other.md")).toEqual([
      {
        label: "Agent",
        submenu: [
          { id: "doc:Ideas/Agent/Debate.md", label: "Debate", checked: false },
          { id: "doc:Ideas/Agent/Notes.md", label: "Notes", checked: false },
        ],
      },
      {
        label: "Deep",
        submenu: [
          { label: "A", submenu: [{ id: "doc:Ideas/Deep/A/x.md", label: "x", checked: false }] },
        ],
      },
      { id: "doc:Ideas/Other.md", label: "Other", checked: true },
    ]);
    expect(folderMenu(DOCS, "Missing", null)).toEqual([]);
  });

  it("lists a folder's other files beside its docs, each with its ending", () => {
    const files = ["Ideas/Agent/Debate.png", "Ideas/Mocks/login.html", "Ideas/plan.pdf"];
    expect(folderMenu(DOCS, "Ideas/Agent", "Ideas/Agent/Debate.png", files)).toEqual([
      { id: "doc:Ideas/Agent/Debate.md", label: "Debate", checked: false },
      { id: "doc:Ideas/Agent/Debate.png", label: "Debate.png", checked: true },
      { id: "doc:Ideas/Agent/Notes.md", label: "Notes", checked: false },
    ]);
    // A folder that holds only files is listed too.
    expect(folderMenu(DOCS, "Ideas/Mocks", null, files)).toEqual([
      { id: "doc:Ideas/Mocks/login.html", label: "login.html", checked: false },
    ]);
    expect(folderMenu(DOCS, "Ideas", null, files).at(-1)).toEqual({
      id: "doc:Ideas/plan.pdf",
      label: "plan.pdf",
      checked: false,
    });
  });

  it("writes a link as Obsidian does: by name, or by path when names clash", () => {
    expect(wikiLinkTo(DOCS, "Ideas/Agent/Debate.md", "Scoreboard")).toBe("[[Debate#Scoreboard]]");
    expect(wikiLinkTo(DOCS, "Top.md", null)).toBe("[[Top]]");
    const clash = [...DOCS, "Elsewhere/Debate.md"];
    expect(wikiLinkTo(clash, "Ideas/Agent/Debate.md", null)).toBe("[[Ideas/Agent/Debate]]");
  });
});
