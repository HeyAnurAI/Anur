import { describe, expect, it } from "vitest";
import { mapName, questionName, sendable, STARTERS } from "./first-question.ts";

describe("the first question", () => {
  it("names the map by the question's first line", () => {
    expect(questionName("Who do we build for first?\nContext below")).toBe(
      "Who do we build for first",
    );
    expect(questionName("What's still undecided?")).toBe("What's still undecided");
  });

  it("keeps the name a file's, cut at a word", () => {
    expect(questionName("Pricing: free/paid #2?")).toBe("Pricing free paid 2");
    const long = questionName(`Which ${"customer ".repeat(20)}first`);
    expect(long.length).toBeLessThanOrEqual(60);
    expect(long.endsWith("customer")).toBe(true);
    expect(questionName("x".repeat(100))).toHaveLength(60);
    expect(questionName("???")).toBe("New map");
  });

  it("takes the agent's name, however long the prompt, else the prompt's first line", () => {
    const prompt = `We launch in March and nothing is settled.\n${"More context. ".repeat(80)}`;
    const startedAs = prompt.slice(0, 80);
    expect(mapName(prompt, { title: "March launch plan" }, startedAs)).toBe("March launch plan");
    expect(mapName(prompt, { title: startedAs }, startedAs)).toBe(
      "We launch in March and nothing is settled",
    );
    expect(mapName(prompt, { title: "Pricing: free/paid" }, startedAs)).toBe("Pricing free paid");
  });

  it("won't send a starter until the sentence is finished", () => {
    for (const { begins } of STARTERS) {
      expect(sendable(begins)).toBe(false);
      expect(sendable(`${begins}a birthday`)).toBe(true);
    }
    expect(sendable("  ")).toBe(false);
  });
});
