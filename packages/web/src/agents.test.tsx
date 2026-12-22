import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AgentInfo } from "@anur/helper/protocol";
import { agentDetail, agentRows, canSwitch, defaultAgentOf } from "./agents-list.ts";
import { choicesOf } from "./session.ts";
import { stepFor } from "./Connect.tsx";

const agent = (over: Partial<AgentInfo>): AgentInfo => ({
  id: "claude-code",
  name: "Claude Code",
  state: "ready",
  install: "https://x",
  runs: true,
  on: true,
  version: "2.1.337",
  ...over,
});

describe("the agents on this Mac (34.3)", () => {
  it("says what each row is: its version, or what's missing and where to get it", () => {
    expect(agentDetail(agent({}))).toEqual({ text: "2.1.337" });
    expect(
      agentDetail(agent({ id: "kiro", name: "Kiro", runs: false, on: false, version: "3.8.2" })),
    ).toEqual({
      text: "3.8.2 · coming next",
    });
    expect(agentDetail(agent({ name: "Kiro", state: "missing" }))).toEqual({
      text: "Not on this Mac",
      get: "Get Kiro",
    });
    expect(agentDetail(agent({ name: "Kiro", state: "old" }))).toEqual({
      text: "Needs a newer Kiro",
      get: "Update Kiro",
    });
  });

  it("lets a switch change only for an agent Connect runs, never the last one on", () => {
    const claude = agent({});
    const kiro = agent({ id: "kiro", name: "Kiro", runs: false, on: false });
    expect(canSwitch(claude, [claude, kiro])).toBe(false);
    expect(canSwitch(kiro, [claude, kiro])).toBe(false);
    const other = agent({ id: "codex", name: "Codex", on: false });
    expect(canSwitch(other, [claude, other])).toBe(true);
    expect(canSwitch(claude, [claude, { ...other, on: true }])).toBe(true);
  });
});

describe("Anur for Mac in one line (34.7)", () => {
  const none = { download: () => undefined, signIn: () => undefined, update: () => undefined };
  it("is offered on the first step and while Anur Connect isn't open", () => {
    for (const link of [{ kind: "none" as const }, { kind: "away" as const }]) {
      const also = renderToStaticMarkup(<>{stepFor(link, false, none)?.also}</>);
      expect(also).toContain("Get Anur for Mac");
      expect(also).toContain("https://apps.heyanur.ai/apps/Anur.dmg");
    }
  });
});

describe("chats on any agent Connect runs (34.5)", () => {
  const claude: AgentInfo = {
    id: "claude-code",
    name: "Claude Code",
    state: "ready",
    install: "https://x",
    runs: true,
    on: true,
  };
  const kiro: AgentInfo = {
    id: "kiro",
    name: "Kiro",
    state: "ready",
    install: "https://y",
    runs: true,
    on: false,
    version: "3.8.2",
  };
  const on = (agents: AgentInfo[], start: string | null = null) => ({
    kind: "on" as const,
    agent: claude,
    agents,
    app: "0.4.2",
    start,
    newer: null,
    updates: false,
    probes: true,
    files: false,
    voice: false,
    voiceCalls: [],
    calls: [],
  });

  it("offers the agents Connect runs, on as Connect keeps them", () => {
    expect(agentRows(on([claude, kiro])).map((r) => [r.id, r.on])).toEqual([
      ["claude-code", true],
      ["kiro", false],
    ]);
    expect(agentRows(on([claude, { ...kiro, on: true }])).map((r) => r.on)).toEqual([true, true]);
    // One that isn't ready is never on, whatever its switch says.
    expect(agentRows(on([claude, { ...kiro, on: true, state: "old" }]))[1]?.on).toBe(false);
  });

  it("reads an older Connect's one agent as on", () => {
    const old = { ...claude };
    delete old.runs;
    delete old.on;
    expect(agentRows(on([old]))).toMatchObject([{ id: "claude-code", on: true }]);
  });

  it("starts a new chat on Connect's default", () => {
    expect(defaultAgentOf(on([claude, kiro], "kiro"))).toBe("kiro");
    expect(defaultAgentOf(on([claude]))).toBe("claude-code");
    expect(defaultAgentOf({ kind: "away" })).toBe("claude-code");
  });

  it("offers no model menu for an agent without models of its own", () => {
    expect(choicesOf({ mode: "auto", model: null }, kiro)).toEqual([]);
    expect(choicesOf({ mode: "auto", model: null }, claude).map((o) => o.id)).toContain("model");
  });
});
