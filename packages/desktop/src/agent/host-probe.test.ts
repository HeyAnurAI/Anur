import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { claudeCode, type AgentAdapter } from "./adapters.ts";
import { AgentHost } from "./host.ts";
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

type Choices = Extract<ToMain, { type: "agent-options" }>;

describe("an agent's choices, read before any thread", () => {
  it("are said to be none when the agent isn't signed in, so the next ask reads them again", async () => {
    const got = new Promise<Choices>((resolve) => {
      hostWith({ FAKE_SIGNED_OUT: "1" }, (m) => {
        if (m.type === "agent-options") resolve(m);
      }).handle({ type: "probe", agent: "claude-code", cwd: agentDir });
    });
    expect(await got).toEqual({ type: "agent-options", agent: "claude-code", options: [] });
  }, 20_000);

  it("with a model picked, bring that model's efforts, as Kiro offers them only then", async () => {
    const answers: Choices[] = [];
    const all = new Promise<void>((resolve) => {
      const host = hostWith({ FAKE_KIRO_MODELS: "1" }, (m) => {
        if (m.type !== "agent-options") return;
        answers.push(m);
        if (answers.length === 3) resolve();
      });
      host.handle({ type: "probe", agent: "claude-code", cwd: agentDir });
      for (const value of ["claude-opus-5.5", "gpt-5.6-terra"])
        host.handle({
          type: "probe",
          agent: "claude-code",
          cwd: agentDir,
          picks: [{ id: "model", value }],
          request: value,
        });
    });
    await all;
    const of = (request?: string) => answers.find((a) => a.request === request)?.options;
    expect(of(undefined)?.map((o) => o.id)).toEqual(["model"]);
    const opus = of("claude-opus-5.5");
    expect(opus?.map((o) => [o.id, o.current])).toEqual([
      ["model", "claude-opus-5.5"],
      ["effortLevel", "medium"],
    ]);
    expect(of("gpt-5.6-terra")?.[1]?.choices.map((c) => c.value)).toEqual([
      "none",
      "low",
      "medium",
    ]);
  }, 20_000);

  it("wait for the models an agent just started lists late, as Kiro does", async () => {
    const got = new Promise<Choices>((resolve) => {
      hostWith({ FAKE_KIRO_MODELS: "late" }, (m) => {
        if (m.type === "agent-options") resolve(m);
      }).handle({ type: "probe", agent: "claude-code", cwd: agentDir });
    });
    expect((await got).options[0]?.choices.map((c) => c.value)).toEqual([
      "auto",
      "claude-opus-5.5",
      "gpt-5.6-terra",
    ]);
  }, 20_000);

  it("leave nothing in the agent's own list of chats, where it deletes them", async () => {
    const calls = async (deletes: boolean) => {
      const file = path.join(await mkdtemp(path.join(tmpdir(), "anur-probe-")), "calls");
      await new Promise<void>((resolve) => {
        hostWith(
          { FAKE_KIRO_MODELS: "1", FAKE_CALLS: file, ...(deletes ? { FAKE_DELETES: "1" } : {}) },
          (m) => {
            if (m.type === "agent-options") resolve();
          },
        ).handle({ type: "probe", agent: "claude-code", cwd: agentDir });
      });
      // The answer comes first; the session is put away just after it.
      for (let i = 0; i < 50; i++) {
        const text = await readFile(file, "utf8").catch(() => "");
        if (text.includes(deletes ? "session/delete" : "session/close")) return text;
        await new Promise((r) => setTimeout(r, 50));
      }
      return readFile(file, "utf8").catch(() => "");
    };
    expect(await calls(true)).toMatch(/^session\/close fake-1\nsession\/delete fake-1\n$/);
    expect(await calls(false)).toBe("session/close fake-1\n");
  }, 20_000);
});
