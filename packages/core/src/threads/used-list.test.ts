import { describe, expect, it } from "vitest";
import { USED_MAX, usedList, usedText } from "./used-list.ts";

const tool = (name: string, input: unknown = {}, status = "completed") => ({
  kind: "tool",
  name,
  input,
  status,
});

describe("what a rebuilt thread is told it used", () => {
  it("names reads, searches, commands and other tools, each once, in order", () => {
    expect(
      usedList([
        { kind: "message" },
        tool("ToolSearch", { query: "select:x" }),
        tool("Read working copy of Plan.md"),
        tool("grep -ri churn data/"),
        tool("Read working copy of Plan.md"),
        tool("mcp__claude_ai_Linear__list_issues", { query: "Anur pilots", fields: ["title"] }),
        tool("mcp__anur__anur_read_section", { doc: "Plan.md", section: "Pricing" }),
        tool("mcp__anur__anur_name_thread", { title: "Pricing" }),
        tool("Fetch https://example.com/prices", {}, "failed"),
      ]),
    ).toEqual([
      "Read working copy of Plan.md",
      "grep -ri churn data/",
      "Linear list_issues: Anur pilots",
      "Anur read_section: Plan.md",
      "Fetch https://example.com/prices (failed)",
    ]);
  });

  it("is nothing when only plumbing ran", () => {
    expect(usedText([tool("ToolSearch"), tool("mcp__anur__anur_offer_options")])).toBeNull();
  });

  it("keeps the latest when there are many", () => {
    const many = Array.from({ length: USED_MAX + 5 }, (_, i) => tool(`Read f${String(i)}.md`));
    const list = usedList(many) ?? [];
    expect(list[0]).toBe("(5 earlier ones left out)");
    expect(list.at(-1)).toBe(`Read f${String(USED_MAX + 4)}.md`);
    expect(list).toHaveLength(USED_MAX + 1);
  });
});
