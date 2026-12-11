import { describe, expect, it } from "vitest";
import type { AgentRow, SessionOption } from "../../../shared/ipc-contract.ts";
import {
  otherThanVoice,
  picked,
  recommendedEffort,
  recommendedModel,
  voiceAgent,
  type VoicePicks,
} from "./voice-picks.ts";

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

describe("who answers in a chat voice mode goes on in", () => {
  const named = (
    id: string,
    name: string,
    current: string,
    choices: [string, string][],
  ): SessionOption => ({
    id,
    name,
    current,
    choices: choices.map(([value, n]) => ({ value, name: n, description: null })),
  });
  const models: [string, string][] = [
    ["opus", "Opus 5.5"],
    ["sonnet", "Sonnet 5.5"],
  ];
  const levels: [string, string][] = [
    ["low", "Low"],
    ["high", "High"],
  ];
  const picks: VoicePicks = {
    agent: "claude-code",
    agents: [],
    model: null,
    effort: null,
    options: [
      { id: "model", value: "sonnet" },
      { id: "effort", value: "low" },
    ],
  };

  it("is named by its model and thinking level when they aren't voice's", () => {
    const chat = {
      agent: "claude-code" as const,
      options: [named("model", "Model", "opus", models), named("effort", "Effort", "high", levels)],
    };
    expect(otherThanVoice(chat, picks)).toBe("Opus 5.5 · High");
  });

  it("isn't named when it is voice's own agent, model and level", () => {
    const chat = {
      agent: "claude-code" as const,
      options: [
        named("model", "Model", "sonnet", models),
        named("effort", "Effort", "low", levels),
      ],
    };
    expect(otherThanVoice(chat, picks)).toBeNull();
  });

  it("names another agent, with what is known of its model", () => {
    expect(otherThanVoice({ agent: "kiro", options: [] }, picks)).toBe("Kiro");
  });
});
