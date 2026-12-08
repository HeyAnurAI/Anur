import { describe, expect, it } from "vitest";
import type { SessionOption } from "../../agent/protocol.ts";
import { replacesKnown } from "./agent-choices.ts";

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
