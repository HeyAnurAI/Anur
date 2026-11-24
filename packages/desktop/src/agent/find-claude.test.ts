import { describe, expect, it } from "vitest";
import { claudeCandidates, findKiro, gitBashCandidates, loginPath } from "./find-claude.ts";

describe("finding Claude Code on Windows", () => {
  it("looks for claude.exe on the PATH, then where its installer puts it", () => {
    expect(claudeCandidates("C:\\Windows;C:\\Tools", "C:\\Users\\ana", "win32")).toEqual([
      "C:\\Windows\\claude.exe",
      "C:\\Tools\\claude.exe",
      "C:\\Users\\ana\\.local\\bin\\claude.exe",
    ]);
  });

  it("uses the PATH Windows gave Anur, with no shell asked", async () => {
    expect(await loginPath("win32")).toBe(process.env.PATH ?? "");
  });

  it("finds Git's bash from a setting, from where git is on the PATH, then from Program Files", () => {
    expect(
      gitBashCandidates("C:\\Windows;D:\\Apps\\Git\\cmd", {
        CLAUDE_CODE_GIT_BASH_PATH: "E:\\bash.exe",
        ProgramFiles: "C:\\Program Files",
      }),
    ).toEqual([
      "E:\\bash.exe",
      "D:\\Apps\\Git\\bin\\bash.exe",
      "C:\\Program Files\\Git\\bin\\bash.exe",
    ]);
  });

  it("has no Kiro there: its guard is a shell script", async () => {
    expect(await findKiro("C:\\Tools", "win32")).toBeNull();
  });
});

describe("finding Claude Code on a Mac", () => {
  it("looks on the PATH, then in the usual folders", () => {
    expect(claudeCandidates("/a:/b", "/Users/ana", "darwin")).toEqual([
      "/a/claude",
      "/b/claude",
      "/Users/ana/.local/bin/claude",
      "/Users/ana/.claude/local/claude",
      "/opt/homebrew/bin/claude",
      "/usr/local/bin/claude",
    ]);
  });
});
