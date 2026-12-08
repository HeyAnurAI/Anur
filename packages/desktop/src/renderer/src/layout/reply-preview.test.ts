import { describe, expect, it } from "vitest";
import { replyPreview } from "./reply-preview.ts";

describe("a reply's preview", () => {
  it("drops Markdown marks and joins the lines", () => {
    expect(
      replyPreview(
        "I've put the plan on the map. It has five branches:\n\n- **Goal:** the beta opens `16 Mar`\n- See [the doc](Plan.md)",
      ),
    ).toBe(
      "I've put the plan on the map. It has five branches: Goal: the beta opens 16 Mar See the doc",
    );
  });

  it("keeps words with underscores and lone stars as they are", () => {
    expect(replyPreview("snake_case_name costs 2 * 3")).toBe("snake_case_name costs 2 * 3");
  });

  it("takes headings and quotes down to their words", () => {
    expect(replyPreview("## Done\n> Checked against the sources")).toBe(
      "Done Checked against the sources",
    );
  });
});
