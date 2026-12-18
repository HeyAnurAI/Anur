import { describe, expect, it } from "vitest";
import { rolledUp, statusChanged } from "./roll-up.ts";
import { buildSectionTree } from "./tree.ts";

const tree = (text: string) => buildSectionTree(text, { fileName: "Plan.md" });
/** `before` with a status set by hand, then its parents rolled up from that change. */
const set = (before: string, after: string) => {
  const t = tree(after);
  return rolledUp(after, t, statusChanged(tree(before), t));
};
const doc = (a: string, b: string, parent = "◌") =>
  `# Plan\n\n## Hire ${parent}\n\n### Write the post ${a}\n\n### Ask Sam ${b}\n`;

describe("a parent task follows the tasks under it as their status changes (38.16)", () => {
  it("goes ◐ when one is done, ✅ when all are, ❌ when all are skipped", () => {
    expect(set(doc("◌", "◌"), doc("✅", "◌"))).toBe(doc("✅", "◌", "◐"));
    expect(set(doc("✅", "◌", "◐"), doc("✅", "✅", "◐"))).toBe(doc("✅", "✅", "✅"));
    expect(set(doc("◌", "❌"), doc("❌", "❌"))).toBe(doc("❌", "❌", "❌"));
  });

  it("goes ⛔ when one failed and none runs, and back to ◌ when none has started", () => {
    expect(set(doc("◌", "◌"), doc("⛔", "◌"))).toBe(doc("⛔", "◌", "⛔"));
    expect(set(doc("✅", "◌", "◐"), doc("◌", "◌", "◐"))).toBe(doc("◌", "◌", "◌"));
  });

  it("leaves a parent set in the same change, and does nothing when no status changed", () => {
    expect(set(doc("◌", "◌"), doc("◌", "◌", "✅"))).toBe(doc("◌", "◌", "✅"));
    const own = doc("◌", "◌", "✅");
    expect(set(own, own.replace("Write the post ◌", "Write the post ◌ 🔺"))).toBe(
      own.replace("Write the post ◌", "Write the post ◌ 🔺"),
    );
  });

  it("goes deepest first, through sections, and leaves boxes without a status alone", () => {
    const before =
      "# Q1\n\n## Launch ◌\n\n### Assets\n\n#### Cover ◌\n\n##### Draft it ✅\n\n##### Check it ◌\n";
    expect(set(before, before.replace("Check it ◌", "Check it ✅"))).toBe(
      "# Q1\n\n## Launch ✅\n\n### Assets\n\n#### Cover ✅\n\n##### Draft it ✅\n\n##### Check it ✅\n",
    );
  });

  it("leaves a parent linked to a tracker's issue to the tracker", () => {
    const linked =
      "# Plan\n\n## Hire ◌ [PIC-1](https://linear.app/x/issue/PIC-1/hire)\n\n### Post ◌\n";
    const done = linked.replace("Post ◌", "Post ✅");
    expect(set(linked, done)).toBe(done);
  });
});
