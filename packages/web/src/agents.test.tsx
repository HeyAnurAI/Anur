import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AgentInfo } from "@anur/helper/protocol";
import { agentDetail, canSwitch } from "./agents-list.ts";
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
