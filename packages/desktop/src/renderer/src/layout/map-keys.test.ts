import { describe, expect, it } from "vitest";
import { MARK_KEYS, mapKeys } from "./map-keys.ts";

const keys = (has: { chats: boolean }) => mapKeys(has).map(([k]) => k);

describe("the strip of keys on a map", () => {
  it("starts with adding boxes and the actions, nothing else", () => {
    expect(keys({ chats: false })).toEqual(["Tab", "Enter", "/"]);
  });

  it("adds the key to a box's chats once the map has one", () => {
    expect(keys({ chats: true })).toEqual(["Tab", "Enter", "/", "⌘-click"]);
  });

  it("never lists the marks' keys: Style says each beside its mark", () => {
    for (const key of Object.values(MARK_KEYS)) expect(keys({ chats: true })).not.toContain(key);
    expect(MARK_KEYS).toEqual({ owner: "⌘A", status: "⌘S", priority: "⌘⇧P", due: "⌘⇧D" });
  });
});

describe("the strip while the map shows one branch", () => {
  it("adds Escape, which goes up one level, right after the actions", () => {
    expect(mapKeys({ chats: false, focused: true }).map(([k]) => k)).toEqual([
      "Tab",
      "Enter",
      "/",
      "Esc",
    ]);
  });
});
