import { describe, expect, it } from "vitest";
import { startedOn } from "./ThreadList.tsx";

describe("the agent a chat started on", () => {
  it("is its first turn's, though it now runs on another", () => {
    expect(startedOn({ agent: "codex", turnAgents: { a1: "kiro", b2: "codex" } })).toBe("kiro");
  });

  it("is the one it runs on before any turn", () => {
    expect(startedOn({ agent: "claude-code" })).toBe("claude-code");
  });
});
