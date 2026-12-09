import { describe, expect, it } from "vitest";
import type { AgentRow, SessionOption } from "../../../shared/ipc-contract.ts";
import { picked, recommendedEffort, recommendedModel, voiceAgent } from "./voice-picks.ts";

const option = (id: string, current: string, values: string[]): SessionOption => ({
  id,
  name: id,
  current,
  choices: values.map((v) => ({ value: v, name: v, description: null })),
});
const row = (id: AgentRow["id"], on: boolean): AgentRow => ({
  id,
  name: id,
  on,
  ready: true,
  version: null,
  fix: null,
  install: null,
  soon: false,
});

describe("voice picks", () => {
  const model = option("model", "opus", ["opus", "claude-sonnet-5-5", "haiku"]);
  const effort = option("effort", "high", ["low", "medium", "high"]);

  it("recommends Sonnet and the lowest thinking level", () => {
    expect(recommendedModel("claude-code", model)).toBe("claude-sonnet-5-5");
    expect(recommendedEffort(effort)).toBe("low");
    // An agent with no tested model, or no low level, recommends none.
    expect(recommendedModel("kiro", model)).toBeNull();
    expect(recommendedEffort(option("effort", "high", ["medium", "high"]))).toBeNull();
  });

  it("takes the saved pick, then the recommended, then the agent's own", () => {
    expect(picked(model, "haiku", "claude-sonnet-5-5").value).toBe("haiku");
    expect(picked(model, undefined, "claude-sonnet-5-5").value).toBe("claude-sonnet-5-5");
    // A saved model the agent no longer offers is not kept.
    expect(picked(model, "gone", "claude-sonnet-5-5").value).toBe("claude-sonnet-5-5");
    expect(picked(model, undefined, null).value).toBe("opus");
    expect(picked(model, undefined, "claude-sonnet-5-5").choices[1]?.recommended).toBe(true);
  });

  it("runs on the picked agent only while it is switched on", () => {
    const rows = [row("claude-code", true), row("kiro", true), row("grok", false)];
    expect(voiceAgent("kiro", rows, "kiro")).toBe("kiro");
    expect(voiceAgent(null, rows, "kiro")).toBe("claude-code");
    expect(voiceAgent("grok", rows, "kiro")).toBe("claude-code");
    expect(voiceAgent(null, [row("claude-code", false), row("kiro", true)], "kiro")).toBe("kiro");
  });
});
