import { describe, expect, it } from "vitest";
import { claudeAppLink } from "./claude-app-link.ts";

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
});
