import { describe, expect, it } from "vitest";
import { THINKING_TOOLS } from "./thinking-tools.ts";

describe("a thinking chat's tools", () => {
  // "Never less able" (AGENTS.md): asking a chat for subagents works as it does in Claude Code.
  it("keeps Claude Code's Agent tool, so a chat can start subagents", () => {
    expect(THINKING_TOOLS).toContain("Agent");
  });
});
