import { describe, expect, it } from "vitest";
import { runStart, type Purpose } from "@anur/core";

/** An Execute or Fact-check's prompt, as the run pipeline's Context stage writes it. */
const actionPrompt = (purpose: Purpose, box: string, note: string) =>
  runStart({ kind: purpose, box, note, host: "doc" }).prompt;

describe("actionPrompt build", () => {
  it("tells the agent to update an earlier Build's doc before making a new one", () => {
    const prompt = actionPrompt("build", "Findings", "");
    expect(prompt).toContain("Look first for what an earlier Build of this section made");
    expect(prompt).toContain("update that doc instead of making a second");
    expect(prompt).toContain("only when there is no earlier one");
  });

  it("moves the built line after the last point once every point is covered", () => {
    const prompt = actionPrompt("build", "Findings", "");
    expect(prompt).toContain('move the section\'s "built" line to the end, after the last point');
  });

  it("doesn't call an edit a proposal: the thread's mode decides whether it lands", () => {
    const prompt = actionPrompt("build", "Findings", "");
    expect(prompt).not.toMatch(/is a proposal|becomes a proposal/);
    expect(prompt).toContain("by the thread's mode");
  });

  it("leaves Check read-only, with no earlier-doc rule", () => {
    expect(actionPrompt("check", "Findings", "")).not.toContain("earlier Build");
  });

  it("keeps the person's note", () => {
    expect(actionPrompt("build", "Findings", " new batch ")).toContain(
      "The person adds: new batch",
    );
  });
});
