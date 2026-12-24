import { describe, expect, it } from "vitest";
import { askBringsBack, staysOnSpace } from "./space-chat.ts";

describe("a space chat across files", () => {
  it("stays when the file in front changes, once it has started", () => {
    expect(staysOnSpace("folder", true)).toBe(true);
  });

  it("lets an Ask the space box with nothing sent follow the file", () => {
    expect(staysOnSpace("folder", false)).toBe(false);
  });

  it("never holds a file's own chat: the panel follows the file, as it did", () => {
    expect(staysOnSpace("section", true)).toBe(false);
    expect(staysOnSpace("doc", true)).toBe(false);
  });

  it("comes back on Ask the space from a file's chats; with none open, or already showing, the box asks anew", () => {
    const open = { tabs: ["t1", null], front: 0 };
    expect(askBringsBack("section", open)).toBe(true);
    expect(askBringsBack("folder", open)).toBe(false);
    expect(askBringsBack("section", { tabs: [null], front: 0 })).toBe(false);
    // Its ask box in front, a chat behind: the box is what was left open.
    expect(askBringsBack("section", { tabs: ["t1", null], front: 1 })).toBe(false);
  });
});
