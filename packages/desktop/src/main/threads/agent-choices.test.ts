import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { SessionOption } from "../../agent/protocol.ts";
import { AgentChoices, ChoicesDue, modelsChanged, replacesKnown } from "./agent-choices.ts";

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

describe("the choices kept for the next launch", () => {
  const dir = () => mkdtempSync(path.join(tmpdir(), "anur-choices-"));

  it("are known at once, and the last ones set are the ones saved", async () => {
    const at = dir();
    const choices = new AgentChoices(at);
    choices.set("claude-code", model("opus"));
    choices.set("claude-code", model("opus", "sonnet"));
    choices.set("kiro", model("auto", "opus"));
    expect(choices.get("claude-code")).toEqual(model("opus", "sonnet"));
    await choices.saved();
    const next = new AgentChoices(at);
    await next.load();
    expect(next.get("claude-code")).toEqual(model("opus", "sonnet"));
    expect(next.get("kiro")).toEqual(model("auto", "opus"));
    expect(readFileSync(path.join(at, "agent", "choices.json"), "utf8")).toContain("sonnet");
  });

  it("only log a save that fails, and save again after it", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    // A file where its folder should be.
    const at = path.join(dir(), "file");
    writeFileSync(at, "");
    const choices = new AgentChoices(at);
    choices.set("claude-code", model("opus", "sonnet"));
    await expect(choices.saved()).resolves.toBeUndefined();
    expect(choices.get("claude-code")).toEqual(model("opus", "sonnet"));
    choices.set("kiro", model("auto", "opus"));
    await choices.saved();
    expect(warned).toHaveBeenCalledTimes(2);
    warned.mockRestore();
  });
});
