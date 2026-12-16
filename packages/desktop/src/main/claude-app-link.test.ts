import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { claudeAppLink, sessionTitle } from "./claude-app-link.ts";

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
      expect(await sessionTitle("abc-123", dir)).toBe("Budget total section");
      expect(await sessionTitle("def-456", dir)).toBeNull();
      expect(await sessionTitle("gone", dir)).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
