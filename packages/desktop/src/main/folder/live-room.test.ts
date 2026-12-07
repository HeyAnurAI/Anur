import { describe, expect, it } from "vitest";
import { repoKey, roomName } from "./live-room.ts";

describe("a doc's room on the live server", () => {
  it("is the same however the repo's address is written", () => {
    const want = "github.com/acme/notes";
    expect(repoKey("https://github.com/Acme/Notes.git")).toBe(want);
    expect(repoKey("git@github.com:Acme/Notes.git")).toBe(want);
    expect(repoKey("ssh://git@github.com/acme/notes")).toBe(want);
    expect(repoKey("https://someone@github.com/acme/notes/")).toBe(want);
  });

  it("differs by repo, by branch and by doc", () => {
    const room = roomName("git@github.com:acme/notes.git", "main", "plans/Launch.md");
    expect(room).toMatch(/^[0-9a-f]{40}$/);
    expect(roomName("https://github.com/acme/notes", "main", "plans/Launch.md")).toBe(room);
    expect(roomName("git@github.com:acme/other.git", "main", "plans/Launch.md")).not.toBe(room);
    expect(roomName("git@github.com:acme/notes.git", "draft", "plans/Launch.md")).not.toBe(room);
    expect(roomName("git@github.com:acme/notes.git", "main", "plans/Other.md")).not.toBe(room);
  });
});
