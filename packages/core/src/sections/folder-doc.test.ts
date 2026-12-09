import { describe, expect, it } from "vitest";
import { folderDocText } from "./folder-doc.ts";

describe("the whole folder's doc", () => {
  it("names a file open with no map as what the person is asking about", () => {
    const text = folderDocText("notes", ["plan.md"], "mocks/New Tab.html");
    expect(text).toContain("The person has mocks/New Tab.html open and is asking about it.");
    expect(text).toContain("edit that file in place");
    expect(text).toContain("- plan.md");
  });

  it("names no file when none is open", () => {
    const text = folderDocText("notes", ["plan.md"]);
    expect(text).not.toContain("open and is asking about it");
    expect(text).toContain("A thread here is about the whole folder");
  });
});
