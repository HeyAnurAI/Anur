import { describe, expect, it } from "vitest";
import { runStart, type Purpose } from "@anur/core";

/** An Execute or Fact-check's prompt, as the run pipeline's Context stage writes it. */
const actionPrompt = (purpose: Purpose, box: string, note: string) =>
  runStart({ kind: purpose, box, note, host: "doc" }).prompt;

describe("actionPrompt build", () => {
  it("tells the agent to update what an earlier run made before making a new one", () => {
    const prompt = actionPrompt("build", "Findings", "");
    expect(prompt).toContain("Look first for what an earlier run of this box made");
    expect(prompt).toContain("update that instead of making a second");
  });

  it("leaves the box's result line to Anur, from the report's made field (38.13)", () => {
    const prompt = actionPrompt("build", "Findings", "");
    expect(prompt).toContain("made field");
    expect(prompt).not.toContain('"built" line');
  });

  it("doesn't call an edit a proposal: the thread's mode decides whether it lands", () => {
    const prompt = actionPrompt("build", "Findings", "");
    expect(prompt).not.toMatch(/is a proposal|becomes a proposal/);
    expect(prompt).toContain("by the thread's mode");
  });

  it("leaves Check read-only, with no earlier-doc rule", () => {
    expect(actionPrompt("check", "Findings", "")).not.toContain("earlier run");
  });

  it("keeps the person's note", () => {
    expect(actionPrompt("build", "Findings", " new batch ")).toContain(
      "The person adds: new batch",
    );
  });
});
