import path from "node:path";
import { describe, expect, it } from "vitest";
import { claudeCode, type AgentAdapter } from "./adapters.ts";
import { AgentHost } from "./host.ts";
import type { ToMain } from "./protocol.ts";

const agentDir = import.meta.dirname;

describe("an agent's choices, read before any thread", () => {
  it("are said to be none when the agent isn't signed in, so the next ask reads them again", async () => {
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
          env: { FAKE_SIGNED_OUT: "1" },
          version: "test",
        }),
    };
    const got = new Promise<Extract<ToMain, { type: "agent-options" }>>((resolve) => {
      const host = new AgentHost(
        (m) => {
          if (m.type === "agent-options") resolve(m);
        },
        {
          node: process.execPath,
          nodeEnv: {},
          hook: path.join(agentDir, "hook.ts"),
          adapters: { "claude-code": fake },
        },
      );
      host.handle({ type: "probe", agent: "claude-code", cwd: agentDir });
    });
    expect(await got).toEqual({ type: "agent-options", agent: "claude-code", options: [] });
  }, 20_000);
});
