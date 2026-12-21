import { describe, expect, it } from "vitest";
import type { SessionOption } from "../../agent/protocol.ts";
import { ChoicesDue, modelsChanged, replacesKnown } from "./agent-choices.ts";

const model = (...values: string[]): SessionOption[] => [
  {
    id: "model",
    name: "Model",
    current: values[0] ?? "",
    choices: values.map((value) => ({ value, name: value, description: null })),
  },
];

describe("an agent's choices just reported, against those known", () => {
  it("replace them when they list models", () => {
    expect(replacesKnown(model("auto"), model("auto", "opus", "sonnet"))).toBe(true);
    expect(replacesKnown(model("auto", "opus"), model("auto", "opus", "sonnet"))).toBe(true);
    expect(replacesKnown([], model("auto"))).toBe(true);
  });

  it("don't replace a known list with a lone model, as Kiro's Auto before its models are listed", () => {
    expect(replacesKnown(model("auto", "opus", "sonnet"), model("auto"))).toBe(false);
  });

  it("don't replace anything when none were read", () => {
    expect(replacesKnown(model("auto", "opus"), [])).toBe(false);
  });
});

describe("asking an agent for its choices again", () => {
  const MIN = 60_000;
  const list = model("opus", "sonnet");

  it("asks once, then again after an hour, as when the agent updated itself meanwhile", () => {
    const due = new ChoicesDue();
    expect(due.take("claude-code", list, 0)).toBe(true);
    expect(due.take("claude-code", list, 59 * MIN)).toBe(false);
    expect(due.take("kiro", list, 59 * MIN)).toBe(true);
    expect(due.take("claude-code", list, 61 * MIN)).toBe(true);
    expect(due.take("claude-code", list, 62 * MIN)).toBe(false);
  });

  it("asks sooner while only a lone model is known, and at once after a failed read", () => {
    const due = new ChoicesDue();
    due.take("kiro", model("auto"), 0);
    expect(due.take("kiro", model("auto"), 10_000)).toBe(false);
    expect(due.take("kiro", model("auto"), 21_000)).toBe(true);
    due.failed("kiro");
    expect(due.take("kiro", list, 21_001)).toBe(true);
  });

  it("tells a changed model menu from the same one", () => {
    expect(modelsChanged(list, model("opus", "sonnet"))).toBe(false);
    expect(modelsChanged(list, model("opus", "sonnet", "saga"))).toBe(true);
    expect(modelsChanged([], list)).toBe(false);
    expect(modelsChanged(list, [])).toBe(false);
  });
});
