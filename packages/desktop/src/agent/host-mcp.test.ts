import { describe, expect, it } from "vitest";
import { mcpKey, mcpOf, mustReopen } from "./host.ts";
import type { SessionSpec } from "./protocol.ts";

const spec = (mcp: SessionSpec["mcp"]) => ({ mcp }) as SessionSpec;

describe("a session's MCP server (34.10)", () => {
  it("is one the agent starts, by command, as the Mac app's threads have", () => {
    expect(
      mcpOf(spec({ command: "/app/Anur", args: ["mcp.js"], env: [{ name: "T", value: "x" }] })),
    ).toEqual([
      { name: "anur", command: "/app/Anur", args: ["mcp.js"], env: [{ name: "T", value: "x" }] },
    ]);
  });

  it("or one already listening, by URL, as Anur Connect serves the map's tools", () => {
    const headers = [{ name: "Authorization", value: "Bearer t" }];
    expect(mcpOf(spec({ url: "http://127.0.0.1:4391/mcp", headers }))).toEqual([
      { type: "http", name: "anur", url: "http://127.0.0.1:4391/mcp", headers },
    ]);
  });

  it("or none", () => {
    expect(mcpOf(spec(null))).toEqual([]);
  });
});

describe("a thread's kept session, when its next message brings a new pass to the map", () => {
  const byUrl = (token: string) =>
    ({
      agent: "claude-code",
      mcp: {
        url: "http://127.0.0.1:4391/mcp",
        headers: [{ name: "Authorization", value: `Bearer ${token}` }],
      },
    }) as SessionSpec;
  const kept = (spec: SessionSpec) => ({ agent: spec.agent, mcp: mcpKey(spec) });

  it("ends and resumes, so the agent calls the map with the pass it takes now", () => {
    expect(mustReopen(kept(byUrl("old")), byUrl("new"), false)).toBe(true);
  });

  it("is kept when the pass is the same, as the Mac app's threads keep theirs", () => {
    expect(mustReopen(kept(byUrl("same")), byUrl("same"), false)).toBe(false);
  });

  it("is kept when it's a spare opened ahead, or on another agent", () => {
    expect(mustReopen(kept(byUrl("old")), byUrl("new"), true)).toBe(false);
    expect(mustReopen(kept(byUrl("old")), { ...byUrl("new"), agent: "kiro" }, false)).toBe(false);
  });
});
