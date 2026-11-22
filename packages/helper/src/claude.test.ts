import { describe, expect, it } from "vitest";
import { agentEnv, readLine, turnArgs } from "./claude.ts";

describe("the agent's run", () => {
  it("has the map's tools and no others", () => {
    const args = turnArgs({ session: "s", resume: false, mcpFile: "/f", model: undefined });
    const value = (flag: string) => args[args.indexOf(flag) + 1];
    expect(value("--tools")).toBe("");
    expect(value("--setting-sources")).toBe("");
    expect(value("--permission-mode")).toBe("dontAsk");
    expect(args).toContain("--strict-mcp-config");
    expect(args.join(" ")).not.toMatch(/skip-permissions|bypassPermissions/);
    for (const tool of (value("--allowedTools") ?? "").split(","))
      expect(tool).toMatch(/^mcp__map__/);
  });

  it("leaves the session it was started from, and passes no sign-in on", () => {
    const env = agentEnv({
      PATH: "/bin",
      CLAUDECODE: "1",
      CLAUDE_CODE_OAUTH_TOKEN: "x",
      CLAUDE_CODE_SESSION_ID: "y",
      CLAUDE_CONFIG_DIR: "/c",
    });
    expect(env).toEqual({
      PATH: "/bin",
      CLAUDE_CONFIG_DIR: "/c",
      CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
    });
  });

  it("runs with the login shell's PATH, as an app opened from Finder has none", () => {
    const env = agentEnv({ PATH: "/usr/bin:/bin", HOME: "/h" }, "/opt/homebrew/bin:/usr/bin");
    expect(env["PATH"]).toBe("/opt/homebrew/bin:/usr/bin");
    expect(env["HOME"]).toBe("/h");
  });

  it("reads words, new messages and the end", () => {
    const event = (e: object) => JSON.stringify({ type: "stream_event", event: e });
    expect(
      readLine(event({ type: "content_block_delta", delta: { type: "text_delta", text: "Hi" } })),
    ).toEqual({
      kind: "text",
      text: "Hi",
    });
    expect(readLine(event({ type: "message_start" }))).toEqual({ kind: "message" });
    expect(readLine('{"type":"result","is_error":false,"result":"Hi"}')).toEqual({
      kind: "end",
      error: null,
    });
    expect(readLine('{"type":"result","is_error":true,"result":"Limit"}')).toEqual({
      kind: "end",
      error: "Limit",
    });
    expect(readLine("not json")).toBeNull();
  });
});
