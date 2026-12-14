import { describe, expect, it } from "vitest";
import { folderDocText } from "./folder-doc.ts";

describe("the whole folder's doc", () => {
  it("names a file open with no map as what the person is asking about", () => {
    const text = folderDocText("notes", ["plan.md"], "mocks/New Tab.html");
    expect(text).toContain("The person has mocks/New Tab.html open and is asking about it.");
    expect(text).toContain("edit that file in place");
    expect(text).toContain("- plan.md");
  });

  it("points the agent at the web page with Anur's browser tools, never as a file to edit", () => {
    const text = folderDocText("notes", ["plan.md"], "https://linear.app/x/issue/PIC-151");
    expect(text).toContain("https://linear.app/x/issue/PIC-151 open in Anur");
    expect(text).toContain("It's in your chat's tab group: read and use it with anur_web_read");
    expect(text).not.toContain("edit that file in place");
  });

  it("names no file when none is open", () => {
    const text = folderDocText("notes", ["plan.md"]);
    expect(text).not.toContain("open and is asking about it");
    expect(text).toContain("A thread here is about the whole folder");
  });
});
