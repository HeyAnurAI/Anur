import { describe, expect, it } from "vitest";
import { printBlocks } from "./print.tsx";

describe("the doc as it prints", () => {
  it("drops the properties, keeps heading levels, and leaves a # in code alone", () => {
    const text =
      "---\ncreated: 2026-11-21\n---\n\n# Plan\n\nIntro.\n\n## Growth\n\n```\n# not a heading\n```\n\n### Ads\n\nPaid.\n";
    expect(printBlocks(text)).toEqual([
      { level: 1, text: "Plan" },
      { level: 0, text: "Intro." },
      { level: 2, text: "Growth" },
      { level: 0, text: "```\n# not a heading\n```" },
      { level: 3, text: "Ads" },
      { level: 0, text: "Paid." },
    ]);
  });
});
