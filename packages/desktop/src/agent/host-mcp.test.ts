import { describe, expect, it } from "vitest";
import { mcpOf } from "./host.ts";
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
