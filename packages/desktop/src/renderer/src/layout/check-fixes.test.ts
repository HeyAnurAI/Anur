import { describe, expect, it } from "vitest";
import { checkFixes, fixHunks, sourceLabel, withFixes } from "./check-fixes.ts";

const claim = (claim: string, verdict: "holds" | "wrong" | "missing", source: string) => ({
  claim,
  verdict,
  source,
  note: "",
});
const base =
  "## Pricing\n\n- Notion Plus costs $8 a month per seat.\n- Obsidian Sync Standard costs $4 a month, billed annually.\n";
const proposed =
  "## Pricing\n\n- Notion Plus costs $10 a month per seat.\n- Obsidian Sync costs $4 a month, billed annually, or $5 billed monthly.\n";
const part = { base, proposed };
const claims = [
  claim("Notion Plus costs $8 a month per seat.", "wrong", "https://www.notion.com/pricing"),
  claim("Obsidian Sync monthly price", "missing", "https://obsidian.md/pricing"),
];

describe("a check's fixes as faint lines on the map (31.9)", () => {
  it("offers two lines corrected in a row as two fixes", () => {
    expect(fixHunks(part)).toHaveLength(2);
  });

  it("shows the words each changes and the source of the claim it corrects", () => {
    const fixes = checkFixes(part, claims);
    expect(fixes[0]).toMatchObject({ hunk: 0, was: "$8", now: "$10" });
    expect(fixes[0]?.source).toBe("https://www.notion.com/pricing");
    // Worded past matching: the claim sharing the most words.
    expect(fixes[1]?.source).toBe("https://obsidian.md/pricing");
  });

  it("keeps one fix and leaves the other waiting", () => {
    const one = withFixes(part, [0]);
    expect(one?.proposed).toContain("$10 a month");
    expect(one?.proposed).toContain("Sync Standard");
    const rest = withFixes(part, [1]);
    expect(rest?.proposed).toContain("$8 a month");
    expect(rest?.proposed).toContain("$5 billed monthly");
    expect(withFixes(part, [])).toBeNull();
  });

  it("names a source by its site, or a file by its name", () => {
    expect(sourceLabel("https://www.notion.com/pricing")).toBe("notion.com");
    expect(sourceLabel("research/prices.md")).toBe("prices.md");
  });
});
