import { describe, expect, it } from "vitest";
import { agentCommand } from "./agent-command.ts";

describe("a command for the agent typed in a chat", () => {
  it("is a slash and a name at the start, with or without words after", () => {
    expect(agentCommand("/compact")).toBe("compact");
    expect(agentCommand("  /compact keep the plan\n")).toBe("compact");
    expect(agentCommand("/clear")).toBe("clear");
    expect(agentCommand("/review src/app.ts")).toBe("review");
    expect(agentCommand("/mcp:server-tool")).toBe("mcp:server-tool");
  });

  it("is never one of Anur's own, which become its prompts", () => {
    for (const own of [
      "/plan",
      "/plan add owners",
      "/deeper",
      "/execute",
      "/fact-check",
      "/check",
      "/draw",
    ])
      expect(agentCommand(own)).toBeNull();
  });

  it("is never a message that only has a slash in it", () => {
    expect(agentCommand("What does /compact do?")).toBeNull();
    expect(agentCommand("/ that was a typo")).toBeNull();
    // A pasted path isn't one: its name runs on into the next slash.
    expect(agentCommand("/Users/me/plan.md is the file")).toBeNull();
    expect(agentCommand("")).toBeNull();
  });
});
