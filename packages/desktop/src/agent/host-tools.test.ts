import path from "node:path";
import { describe, expect, it } from "vitest";
import { claudeCode, type AgentAdapter } from "./adapters.ts";
import { AgentHost, claudeTools, kiroTools } from "./host.ts";
import type { ToMain } from "./protocol.ts";

const agentDir = import.meta.dirname;

function hostWith(env: Record<string, string>, on: (m: ToMain) => void): AgentHost {
  const real = claudeCode({
    node: process.execPath,
    nodeEnv: {},
    adapter: "",
    adapterVersion: "",
    locate: () => Promise.resolve({ claude: null, version: null, path: "" }),
  });
  const fake: AgentAdapter = {
    ...real,
    adapterVersion: "test",
    launch: () =>
      Promise.resolve({
        command: process.execPath,
        args: [path.join(agentDir, "testing", "fake-agent.ts")],
        env,
        version: "test",
      }),
  };
  return new AgentHost(on, {
    node: process.execPath,
    nodeEnv: {},
    hook: path.join(agentDir, "hook.ts"),
    adapters: { "claude-code": fake },
  });
}

describe("an agent's tools, read before a plan starts (38.26)", () => {
  it("reads Claude Code's MCP servers from a throwaway session's /mcp", async () => {
    const servers = [
      { name: "claude.ai Gmail", status: "connected" },
      { name: "plugin:design:figma", status: "needs-auth" },
      { name: "plugin:design:gmail", status: "failed" },
      { name: "linear", status: "disabled" },
    ];
    const got = new Promise<ToMain>((resolve) => {
      hostWith({ FAKE_MCP: JSON.stringify(servers) }, (m) => {
        if (m.type === "agent-tools") resolve(m);
      }).handle({ type: "tools", agent: "claude-code", cwd: agentDir, request: "r1" });
    });
    expect(await got).toEqual({
      type: "agent-tools",
      agent: "claude-code",
      request: "r1",
      tools: [
        { name: "claude.ai Gmail", state: "ready" },
        { name: "plugin:design:figma", state: "sign-in" },
        { name: "plugin:design:gmail", state: "failed" },
      ],
    });
  }, 20_000);

  it("says none when the agent isn't signed in", async () => {
    const got = new Promise<ToMain>((resolve) => {
      hostWith({ FAKE_SIGNED_OUT: "1" }, (m) => {
        if (m.type === "agent-tools") resolve(m);
      }).handle({ type: "tools", agent: "claude-code", cwd: agentDir, request: "r2" });
    });
    expect(await got).toMatchObject({ tools: [], request: "r2" });
  }, 20_000);

  it("reads each agent's own words for a server's state", () => {
    expect(claudeTools([{ name: "a", status: "pending" }, { status: "connected" }, "x"])).toEqual([
      { name: "a", state: "starting" },
    ]);
    expect(claudeTools(null)).toEqual([]);
    expect(
      kiroTools(
        new Map([
          ["figma", "failed"],
          ["gmail", "connected"],
          ["off", "disabled"],
          ["slow", "connecting"],
        ]),
      ),
    ).toEqual([
      { name: "figma", state: "failed" },
      { name: "gmail", state: "ready" },
      { name: "slow", state: "starting" },
    ]);
  });
});
