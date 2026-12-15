import { describe, expect, it } from "vitest";
import { loadNewChatPrivacy } from "./new-chat-privacy-pref.ts";

describe("how new chats start", () => {
  it("is private until public is picked", () => {
    const m = new Map<string, string>();
    const s = { getItem: (k: string) => m.get(k) ?? null };
    expect(loadNewChatPrivacy(s)).toBe("private");
    m.set("anur.newChatPrivacy", "public");
    expect(loadNewChatPrivacy(s)).toBe("public");
    m.set("anur.newChatPrivacy", "odd");
    expect(loadNewChatPrivacy(s)).toBe("private");
  });

  it("reads blocked storage as private", () => {
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
    };
    expect(loadNewChatPrivacy(blocked)).toBe("private");
  });
});
