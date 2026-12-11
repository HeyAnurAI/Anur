import { describe, expect, it } from "vitest";
import { mapKeys } from "./map-keys.ts";

const keys = (has: { chats: boolean; tasks: boolean }) => mapKeys(has).map(([k]) => k);

describe("the strip of keys on a map", () => {
  it("starts with adding boxes and the actions, nothing else", () => {
    expect(keys({ chats: false, tasks: false })).toEqual(["Tab", "Enter", "/"]);
  });

  it("adds the key to a box's chats once the map has one", () => {
    expect(keys({ chats: true, tasks: false })).toEqual(["Tab", "Enter", "/", "⌘-click"]);
  });

  it("adds the marks' keys once a box is a task, with or without chats", () => {
    expect(keys({ chats: false, tasks: true })).toEqual([
      "Tab",
      "Enter",
      "/",
      "⌘S",
      "⌘A",
      "⌘⇧P",
      "⌘⇧D",
    ]);
    expect(keys({ chats: true, tasks: true })).toHaveLength(8);
  });
});

describe("the strip while the map shows one branch", () => {
  it("adds Escape, which goes up one level, right after the actions", () => {
    expect(mapKeys({ chats: false, tasks: false, focused: true }).map(([k]) => k)).toEqual([
      "Tab",
      "Enter",
      "/",
      "Esc",
    ]);
  });
});
