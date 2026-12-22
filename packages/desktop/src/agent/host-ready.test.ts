import path from "node:path";
import { describe, expect, it } from "vitest";
import { claudeCode, type AgentAdapter, type Ready } from "./adapters.ts";
import { AgentHost } from "./host.ts";
import type { ToMain } from "./protocol.ts";

const agentDir = import.meta.dirname;

/** A host whose one agent is the fake, asked whether it's ready as `answers` says, in turn. */
function hostWith(answers: Ready[], on: (m: ToMain) => void) {
  const real = claudeCode({
    node: process.execPath,
    nodeEnv: {},
    adapter: "",
    adapterVersion: "",
    locate: () => Promise.resolve({ claude: null, version: null, path: "" }),
  });
  const seen = { launches: 0 };
  const fake: AgentAdapter = {
    ...real,
    adapterVersion: "test",
    launch: () => {
      seen.launches++;
      return Promise.resolve({
        command: process.execPath,
        args: [path.join(agentDir, "testing", "fake-agent.ts")],
        env: {},
        version: "test",
      });
    },
    ready: () => Promise.resolve(answers.shift() ?? null),
  };
  const host = new AgentHost(on, {
    node: process.execPath,
    nodeEnv: {},
    hook: path.join(agentDir, "hook.ts"),
    adapters: { "claude-code": fake },
  });
  return { host, seen };
}

type Status = Extract<ToMain, { type: "status" }>;

const firstStatus = (answers: Ready[]) =>
  new Promise<{ status: Status; launches: number }>((resolve) => {
    const { host, seen } = hostWith(answers, (m) => {
      if (m.type === "status") resolve({ status: m, launches: seen.launches });
    });
    host.handle({ type: "probe", agent: "claude-code", cwd: agentDir });
  });

describe("an agent that must take up Anur's guard itself (Codex's hooks)", () => {
  it("is started once more when it asks, and connects once it's ready", async () => {
    const { status, launches } = await firstStatus(["again", null]);
    expect(status.connected).toBe(true);
    expect(launches).toBe(2);
  }, 20_000);

  it("never connects when it won't run the guard, and says why", async () => {
    const { status, launches } = await firstStatus([{ fail: "Codex didn't load Anur's hook." }]);
    expect(status).toMatchObject({ connected: false, reason: "Codex didn't load Anur's hook." });
    expect(launches).toBe(1);
  }, 20_000);
});
