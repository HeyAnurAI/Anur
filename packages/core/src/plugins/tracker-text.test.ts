import { describe, expect, it } from "vitest";
import { buildSectionTree } from "../sections/tree.ts";
import { issueDescription } from "./tracker-text.ts";

const doc = [
  "# Launch",
  "",
  "The whole plan, which an issue doesn't need.",
  "",
  "## Channels and dates",
  "",
  "Book everything two weeks out.",
  "",
  "### Book the truck",
  "",
  "Call Sam's Trucks, ask for the 12th.",
  "",
  "#### Confirm the deposit",
  "",
  "A child's text isn't the box's own.",
  "",
].join("\n");

describe("an issue's description", () => {
  it("says where the box sits, its own text, its parent's, and the way back", () => {
    const tree = buildSectionTree(doc, { fileName: "launch.md" });
    const i = tree.sections.findIndex((s) => s.path.at(-1) === "Book the truck");
    expect(issueDescription(doc, tree, i, "https://spaces.heyanur.ai/open.html?x")).toBe(
      [
        "_Launch › Channels and dates › Book the truck_",
        "Call Sam's Trucks, ask for the 12th.",
        "**Channels and dates**\n> Book everything two weeks out.",
        "[Open in Anur](https://spaces.heyanur.ai/open.html?x)",
      ].join("\n\n"),
    );
  });

  it("leaves out the title's text, and a child's", () => {
    const tree = buildSectionTree(doc, { fileName: "launch.md" });
    const i = tree.sections.findIndex((s) => s.path.at(-1) === "Channels and dates");
    const d = issueDescription(doc, tree, i, null);
    expect(d).not.toContain("whole plan");
    expect(d).not.toContain("Sam's Trucks");
  });

  it("never runs past its cap, however long the box and its parent are", () => {
    const long = `# T\n\n## Parent\n\n${"word ".repeat(800)}\n\n### Box\n\n${"line of text\n".repeat(300)}`;
    const tree = buildSectionTree(long, { fileName: "t.md" });
    const i = tree.sections.findIndex((s) => s.path.at(-1) === "Box");
    const d = issueDescription(long, tree, i, "https://spaces.heyanur.ai/open.html?x", 1500);
    expect(d.length).toBeLessThanOrEqual(1500);
    expect(d).toContain("[Open in Anur]");
  });
});
