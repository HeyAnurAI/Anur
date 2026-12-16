import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { claudeAppLink, projectDirName, sessionTitle } from "./claude-app-link.ts";

describe("the Claude Code app link", () => {
  it("opens the chat's folder with /resume and its session in the prompt box", () => {
    const link = new URL(claudeAppLink("/Users/me/My Notes", "abc-123"));
    expect(link.protocol).toBe("claude:");
    expect(link.href.startsWith("claude://code/new?")).toBe(true);
    expect(link.searchParams.get("folder")).toBe("/Users/me/My Notes");
    expect(link.searchParams.get("q")).toBe("/resume abc-123");
    expect(link.href).not.toContain("+");
  });

  it("opens just the folder when this Mac has no session for the chat", () => {
    const link = new URL(claudeAppLink("C:\\Users\\me\\notes", null));
    expect(link.searchParams.get("folder")).toBe("C:\\Users\\me\\notes");
    expect(link.searchParams.has("q")).toBe(false);
  });

  it("finds the session by its title, which the app's /resume searches, when it has one", () => {
    const link = new URL(claudeAppLink("/Users/me/notes", "abc-123", "Budget total section"));
    expect(link.searchParams.get("q")).toBe("/resume Budget total section");
  });
});

describe("a session's title, as Claude Code keeps it", () => {
  it("is the newest ai-title line in its project folder, and none when it has none", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "anur-claude-"));
    try {
      const project = path.join(dir, "projects", "-Users-me-notes");
      mkdirSync(project, { recursive: true });
      writeFileSync(
        path.join(project, "abc-123.jsonl"),
        [
          JSON.stringify({ type: "user", message: { content: "Hi" } }),
          JSON.stringify({ type: "ai-title", aiTitle: "Trip budget" }),
          JSON.stringify({ type: "ai-title", aiTitle: "Budget total section" }),
          '{"type":"ai-ti',
        ].join("\n"),
      );
      writeFileSync(path.join(project, "def-456.jsonl"), JSON.stringify({ type: "user" }));
      expect(await sessionTitle("abc-123", null, dir)).toBe("Budget total section");
      expect(await sessionTitle("def-456", null, dir)).toBeNull();
      expect(await sessionTitle("gone", null, dir)).toBeNull();
      // Looked for first in the chat's own folder's project, by Claude Code's name for it.
      expect(await sessionTitle("abc-123", "/Users/me/notes", dir)).toBe("Budget total section");
      expect(await sessionTitle("abc-123", "/Users/me/elsewhere", dir)).toBe(
        "Budget total section",
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("Claude Code's project folder for a working folder", () => {
  it("is its path with each character other than a letter or digit a dash", () => {
    expect(projectDirName("/Users/me/Library/Application Support/Anur Connect/map")).toBe(
      "-Users-me-Library-Application-Support-Anur-Connect-map",
    );
    expect(projectDirName("/Users/me/repo/.claude/worktrees/a")).toBe(
      "-Users-me-repo--claude-worktrees-a",
    );
  });
});
