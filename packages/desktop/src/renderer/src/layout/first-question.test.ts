import { describe, expect, it } from "vitest";
import {
  exampleAt,
  EXAMPLES,
  mapName,
  questionName,
  sendable,
  teamTemplate,
  templateBody,
  TEMPLATES,
  withTemplate,
} from "./first-question.ts";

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
    for (const { begins } of TEMPLATES) {
      expect(sendable(begins)).toBe(false);
      expect(sendable(`${begins}a birthday`)).toBe(true);
    }
    expect(sendable("  ")).toBe(false);
  });

  it("starts a template's map with its boxes as sections, and tells the agent so", () => {
    const launch = TEMPLATES.find((t) => t.id === "launch");
    if (!launch) throw new Error("no launch template");
    expect(templateBody(launch)).toBe(
      "## Goal and the number\n\n## Who it's for\n\n## Message\n\n## Channels and dates\n\n## Risks\n",
    );
    const asked = withTemplate("Plan the launch of Tally for teams", launch);
    expect(asked.startsWith("Plan the launch of Tally for teams\n\n")).toBe(true);
    expect(asked).toContain("Goal and the number; Who it's for; Message");
    expect(withTemplate("Just a question", null)).toBe("Just a question");
  });

  it("reads a team's template from its doc", () => {
    const t = teamTemplate(
      "templates/Board Update.md",
      "---\ncreated: 2026-12-06\n---\n# Board Update\n\nWrite the board update for \n\n## Numbers\n\nRevenue.\n\n### Detail\n\n## Asks\n",
    );
    expect(t).toEqual({
      id: "team:templates/Board Update.md",
      label: "Board Update",
      begins: "Write the board update for ",
      boxes: ["Numbers", "Asks"],
      icon: "doc",
    });
    expect(teamTemplate("templates/Empty.md", "# Empty\n\nNothing here.\n")).toBeNull();
    expect(teamTemplate("templates/Flat.md", "## One\n## Two\n")?.boxes).toEqual(["One", "Two"]);
    expect(sendable("Write the board update for", t ? [t] : [])).toBe(false);
  });
});

describe("Try an example", () => {
  it("fills a whole request that can be sent as it is, on its template's opening line", () => {
    for (const e of EXAMPLES) {
      const t = TEMPLATES.find((x) => x.id === e.template);
      expect(t, e.template).toBeDefined();
      expect(e.text.startsWith(t?.begins ?? "\u0000"), e.text).toBe(true);
      expect(sendable(e.text)).toBe(true);
    }
  });

  it("goes round its examples, a different one each click", () => {
    const seen = [0, 1, 2, 3].map((n) => exampleAt(n)?.text);
    expect(new Set(seen.slice(0, 3)).size).toBe(3);
    expect(seen[3]).toBe(seen[0]);
  });
});
