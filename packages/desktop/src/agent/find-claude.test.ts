import { describe, expect, it, vi } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  claudeCandidates,
  findKiro,
  gitBashCandidates,
  loginPath,
  lookForClaude,
  npmClaudeCandidates,
} from "./find-claude.ts";

describe("finding Claude Code on Windows", () => {
  it("looks for claude.exe on the PATH, then where its installer puts it", () => {
    expect(claudeCandidates("C:\\Windows;C:\\Tools", "C:\\Users\\ana", "win32")).toEqual([
      "C:\\Windows\\claude.exe",
      "C:\\Tools\\claude.exe",
      "C:\\Users\\ana\\.local\\bin\\claude.exe",
    ]);
  });

  it("looks where WinGet links it too: installed while Anur is open, it isn't on Anur's PATH", () => {
    expect(
      claudeCandidates("C:\\Tools", "C:\\Users\\ana", "win32", {
        LOCALAPPDATA: "C:\\Users\\ana\\AppData\\Local",
      }),
    ).toEqual([
      "C:\\Tools\\claude.exe",
      "C:\\Users\\ana\\.local\\bin\\claude.exe",
      "C:\\Users\\ana\\AppData\\Local\\Microsoft\\WinGet\\Links\\claude.exe",
    ]);
  });

  it("knows where npm leaves its copy, which Anur can't start", () => {
    expect(
      npmClaudeCandidates("C:\\Tools", { APPDATA: "C:\\Users\\ana\\AppData\\Roaming" }),
    ).toEqual(["C:\\Tools\\claude.cmd", "C:\\Users\\ana\\AppData\\Roaming\\npm\\claude.cmd"]);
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

describe("one look for Claude Code", () => {
  it("says where it found it and every place it looked", async () => {
    vi.stubEnv("ANUR_CLAUDE", "");
    const dir = await mkdtemp(path.join(os.tmpdir(), "anur-look-"));
    try {
      await writeFile(path.join(dir, "claude"), "#!/bin/sh\n", { mode: 0o755 });
      const look = await lookForClaude(dir, "darwin");
      expect(look).toMatchObject({ claude: path.posix.join(dir, "claude"), npm: null });
      expect(look.looked).toEqual(claudeCandidates(dir, os.homedir(), "darwin"));
    } finally {
      await rm(dir, { recursive: true });
      vi.unstubAllEnvs();
    }
  });
});

it("only Claude Code is looked for on Windows: the others' guards are shell scripts", async () => {
  const { findCopilot, findGrok, findKiro, findOpencode } = await import("./find-claude.ts");
  for (const find of [findKiro, findGrok, findCopilot, findOpencode])
    expect(await find("C:\\bin", "win32")).toBeNull();
});
